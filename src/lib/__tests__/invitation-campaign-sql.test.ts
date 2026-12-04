import { execFile, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

// Disposable loopback-only PostgreSQL (docs/release-candidates/run-focused-worker-tests.sh).
// Own throwaway database "inv"; never a hosted database. All people and firms are fictional.
const base = ["-h", "/tmp/worker-local-pg/socket", "-p", "55439", "-U", "local_worker", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"];
const args = [...base, "-d", "inv"];
const sql = (q: string) => execFileSync("psql", [...args, "-c", q], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const fails = (q: string) => { try { sql(q); return ""; } catch (e: any) { return String(e.stderr ?? e.message); } };
const run = promisify(execFile);

const U = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const FIRM = U(1), FIRM2 = U(2), CAMP = U(10), CAMP2 = U(11), AGENT_ORG = U(20), BOOK = U(21), LENDER_ORG = U(22), ADMIN = U(30);
const CLIENT = { C: U(0xc), D: U(0xd), E: U(0xe) };

const person = (k: string) => ({ import_key: `k-${k}`, name: `Person ${k}`, email: `${k.toLowerCase()}@example.invalid`, address_line1: `${k.charCodeAt(0)} Test Lane`, zip: "30301", address_key: `${k.charCodeAt(0)} test ln|30301` });
const reserve = (camp: string, source: "firm" | "agent", org: string | null, rows: unknown[]) =>
  JSON.parse(sql(`SELECT reserve_invitation_households('${camp}','${source}',${org ? `'${org}'` : "NULL"},'${JSON.stringify(rows).replace(/'/g, "''")}'::jsonb)`));
const agentRow = (k: keyof typeof CLIENT) => ({ ...person(k), import_key: `client:${CLIENT[k]}`, client_id: CLIENT[k] });
const count = (q: string) => Number(sql(`SELECT count(*) FROM ${q}`));

beforeAll(() => {
  execFileSync("psql", [...base, "-d", "postgres", "-c", "DROP DATABASE IF EXISTS inv"], { stdio: "pipe" });
  execFileSync("psql", [...base, "-d", "postgres", "-c", "CREATE DATABASE inv"], { stdio: "pipe" });
  sql(`DO $$ BEGIN
      IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
      IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF; END $$;
    CREATE TABLE lender_orgs(id uuid PRIMARY KEY, org_type text NOT NULL, profile_allowance integer NOT NULL DEFAULT 0);
    CREATE TABLE lender_portfolios(id uuid PRIMARY KEY, lender_org_id uuid NOT NULL);
    CREATE TABLE lender_portfolio_clients(id uuid PRIMARY KEY, portfolio_id uuid NOT NULL, archived_at timestamptz);
    CREATE TABLE property_enrichment_queue(portfolio_client_id uuid);
    CREATE TABLE homeowner_claim_invites(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), client_id uuid NOT NULL REFERENCES lender_portfolio_clients(id),
      org_id uuid NOT NULL, created_by uuid NOT NULL, email text NOT NULL, nonce text NOT NULL, expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz, claimed_at timestamptz, claimed_by uuid, activated_at timestamptz);
    CREATE TABLE home_component_service_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, entered_by_role text, entered_by_user_id uuid, action text NOT NULL, serviced_on date);`);
  sql(readFileSync("src/lib/invitation-campaign-migration.sql", "utf8"));
});

beforeEach(() => {
  sql(`TRUNCATE invitation_sends, invitation_claim_invites, home_component_service_log, homeowner_claim_invites, invitation_recipients, invitation_households, invitation_campaigns, invitation_firms, lender_portfolio_clients, lender_portfolios, lender_orgs CASCADE;
    INSERT INTO invitation_firms(id,name) VALUES ('${FIRM}','Fictional Closing Co'),('${FIRM2}','Other Fictional Firm');
    INSERT INTO invitation_campaigns(id,firm_id,name,household_capacity,state) VALUES ('${CAMP}','${FIRM}','Holiday test',10,'approved'),('${CAMP2}','${FIRM2}','Other test',10,'draft');
    INSERT INTO lender_orgs VALUES ('${AGENT_ORG}','agent',3),('${LENDER_ORG}','lender',5);
    INSERT INTO lender_portfolios VALUES ('${BOOK}','${AGENT_ORG}');
    INSERT INTO lender_portfolio_clients VALUES ('${CLIENT.C}','${BOOK}',null),('${CLIENT.D}','${BOOK}',null),('${CLIENT.E}','${BOOK}',null);`);
});

const approve = (camp = CAMP) =>
  sql(`UPDATE invitation_campaigns SET sender_name='Fictional Closing Co', reply_to_email='hello@example.invalid', copy_version='v1' WHERE id='${camp}';
       UPDATE invitation_campaigns SET state='approved', approved_by='${ADMIN}' WHERE id='${camp}'`);

describe("invitation campaign storage (local PostgreSQL)", () => {
  it("creates campaigns as drafts even when another state is supplied", () => {
    expect(sql(`SELECT state FROM invitation_campaigns WHERE id='${CAMP}'`)).toBe("draft");
  });

  it("firm A,B,C plus agent C,D,E reserves five households and keeps both sources for C", () => {
    const firm = reserve(CAMP, "firm", null, ["A", "B", "C"].map(person));
    expect(firm.outcomes).toEqual({ eligible: 3 });
    const agent = reserve(CAMP, "agent", AGENT_ORG, (["C", "D", "E"] as const).map(agentRow));
    expect(agent.outcomes).toEqual({ linked: 1, eligible: 2 });
    expect(agent.reserved).toBe(5);
    expect(count("invitation_households")).toBe(5);
    expect(sql(`SELECT string_agg(source_type||':'||status, ',' ORDER BY source_type) FROM invitation_recipients WHERE email_key='c@example.invalid'`)).toBe("agent:linked,firm:eligible");
    expect(count("invitation_recipients r JOIN invitation_households h ON h.id=r.household_id WHERE h.email_key='c@example.invalid'")).toBe(2);
  });

  it("a repeat import changes nothing", () => {
    reserve(CAMP, "firm", null, ["A", "B", "C"].map(person));
    const again = reserve(CAMP, "firm", null, ["A", "B", "C"].map(person));
    expect(again.outcomes).toEqual({ repeat: 3 });
    expect(count("invitation_households")).toBe(3);
    expect(count("invitation_recipients")).toBe(3);
  });

  it("concurrent imports never duplicate a household or pass capacity", async () => {
    sql(`UPDATE invitation_campaigns SET household_capacity=3 WHERE id='${CAMP}'`);
    const rows = JSON.stringify(["A", "B", "C", "D", "E"].map(person));
    await Promise.all(Array.from({ length: 6 }, () =>
      run("psql", [...args, "-c", `SELECT reserve_invitation_households('${CAMP}','firm',NULL,'${rows}'::jsonb)`])));
    expect(count("invitation_households")).toBe(3);
    expect(count("invitation_recipients")).toBe(5);
    expect(count("invitation_recipients WHERE status='waiting_capacity' AND reason='campaign_full'")).toBe(2);
  });

  it("address alone or email alone never merges: the row is held for review and reserves nothing", () => {
    reserve(CAMP, "firm", null, [person("A")]);
    const out = reserve(CAMP, "firm", null, [
      { ...person("A"), import_key: "k-A2", email: "someone-else@example.invalid" },
      { ...person("A"), import_key: "k-A3", address_key: "999 other rd|30301" },
    ]);
    expect(out.outcomes).toEqual({ review: 2 });
    expect(out.reserved).toBe(1);
    expect(sql(`SELECT string_agg(reason, ',' ORDER BY reason) FROM invitation_recipients WHERE status='review'`)).toBe("same_address_different_email,same_email_different_address");
    expect(count("invitation_recipients WHERE status='review' AND household_id IS NULL AND matched_household_id IS NOT NULL")).toBe(2);
  });

  it("records opted-out and incomplete rows with a visible reason and no slot", () => {
    const out = reserve(CAMP, "firm", null, [
      { ...person("A"), suppressed: true },
      { ...person("B"), email: "" },
      { ...person("C"), address_key: "" },
    ]);
    expect(out.outcomes).toEqual({ suppressed: 1, invalid: 2 });
    expect(out.reserved).toBe(0);
    expect(JSON.parse(sql(`SELECT invitation_campaign_summary('${CAMP}')`)).reasons).toEqual({ opted_out: 1, missing_email: 1, missing_address: 1 });
  });

  it("a full agent workspace gains no book capacity: nothing is added to any book and outsiders are rejected", () => {
    const before = count("lender_portfolio_clients");
    const out = reserve(CAMP, "agent", AGENT_ORG, [agentRow("C"), agentRow("D"), agentRow("E"), { ...person("Z"), import_key: "client:new", client_id: U(0x99) }]);
    expect(out.outcomes).toEqual({ eligible: 3, invalid: 1 });
    expect(sql(`SELECT reason FROM invitation_recipients WHERE status='invalid'`)).toBe("not_in_agent_book");
    expect(count("lender_portfolio_clients")).toBe(before);
    expect(count("property_enrichment_queue")).toBe(0);
    expect(sql(`SELECT profile_allowance FROM lender_orgs WHERE id='${AGENT_ORG}'`)).toBe("3");
    expect(fails(`SELECT reserve_invitation_households('${CAMP}','agent','${LENDER_ORG}','[]'::jsonb)`)).toContain("Agent workspace not found");
  });

  it("claiming through the firm link (no agent, no book client) stops reminders", () => {
    approve();
    reserve(CAMP, "firm", null, [person("A")]);
    const h = sql(`SELECT id FROM invitation_households`);
    sql(`INSERT INTO invitation_sends(campaign_id,household_id,kind,status,provider_accepted_at) VALUES ('${CAMP}','${h}','invitation','accepted',now() - interval '6 days')`);
    sql(`INSERT INTO invitation_claim_invites(org_id,created_by,email,nonce,expires_at,campaign_id,household_id) VALUES ('${FIRM}','${ADMIN}','a@example.invalid','n',now()+interval '14 days','${CAMP}','${h}')`);
    sql(`UPDATE invitation_claim_invites SET claimed_at=now(), claimed_by='${U(40)}', home_confirmed_at=now()`);
    expect(count("invitation_households WHERE claimed_at IS NOT NULL")).toBe(1);
    expect(fails(`INSERT INTO invitation_sends(campaign_id,household_id,kind) VALUES ('${CAMP}','${h}','reminder')`)).toContain("already claimed");
    expect(JSON.parse(sql(`SELECT invitation_campaign_summary('${CAMP}')`))).toMatchObject({ invitations_accepted: 1, reminders_accepted: 0, claims: 1, activations: 0 });
    // A professional's entry never activates; the homeowner's own completed entry does.
    sql(`INSERT INTO home_component_service_log(user_id,entered_by_role,action) VALUES ('${U(40)}','agent','serviced')`);
    expect(JSON.parse(sql(`SELECT invitation_campaign_summary('${CAMP}')`)).activations).toBe(0);
    sql(`INSERT INTO home_component_service_log(user_id,action) VALUES ('${U(40)}','serviced')`);
    expect(JSON.parse(sql(`SELECT invitation_campaign_summary('${CAMP}')`))).toMatchObject({ claims: 1, activations: 1 });
    expect(count("homeowner_claim_invites")).toBe(0);
  });

  it("claiming through the agent's own link for the same client also stops reminders", () => {
    approve();
    reserve(CAMP, "firm", null, [person("C")]);
    reserve(CAMP, "agent", AGENT_ORG, [agentRow("C")]);
    sql(`INSERT INTO homeowner_claim_invites(client_id,org_id,created_by,email,nonce,expires_at) VALUES ('${CLIENT.C}','${AGENT_ORG}','${ADMIN}','c@example.invalid','n',now()+interval '14 days')`);
    sql(`UPDATE homeowner_claim_invites SET claimed_at=now()`);
    expect(count("invitation_households WHERE claimed_at IS NOT NULL")).toBe(1);
  });

  it("allows one invitation, then one reminder only five days after the provider accepted it", () => {
    approve();
    reserve(CAMP, "firm", null, [person("A")]);
    const h = sql(`SELECT id FROM invitation_households`);
    const send = (kind: string, extra = "") => fails(`INSERT INTO invitation_sends(campaign_id,household_id,kind${extra ? ",status,provider_accepted_at" : ""}) VALUES ('${CAMP}','${h}','${kind}'${extra})`);
    expect(send("reminder")).toContain("five days");
    expect(send("invitation", ",'accepted',now() - interval '4 days'")).toBe("");
    expect(send("invitation")).toContain("invitation_sends_one_per_kind");
    expect(send("reminder")).toContain("five days");
    sql(`UPDATE invitation_sends SET provider_accepted_at = now() - interval '5 days 1 minute'`);
    expect(send("reminder")).toBe("");
    expect(send("reminder")).toContain("invitation_sends_one_per_kind");
  });

  it("a failed (not accepted) invitation never unlocks a reminder", () => {
    approve();
    reserve(CAMP, "firm", null, [person("A")]);
    const h = sql(`SELECT id FROM invitation_households`);
    sql(`INSERT INTO invitation_sends(campaign_id,household_id,kind,status,created_at) VALUES ('${CAMP}','${h}','invitation','failed',now() - interval '9 days')`);
    expect(fails(`INSERT INTO invitation_sends(campaign_id,household_id,kind) VALUES ('${CAMP}','${h}','reminder')`)).toContain("five days");
  });

  it("draft and paused campaigns cannot record sends; changed sending details need renewed approval", () => {
    reserve(CAMP, "firm", null, [person("A")]);
    const h = sql(`SELECT id FROM invitation_households`);
    const invite = () => fails(`INSERT INTO invitation_sends(campaign_id,household_id,kind) VALUES ('${CAMP}','${h}','invitation')`);
    expect(invite()).toContain("not approved");
    expect(fails(`UPDATE invitation_campaigns SET state='approved', approved_by='${ADMIN}' WHERE id='${CAMP}'`)).toContain("required before approval");
    approve();
    expect(sql(`SELECT state FROM invitation_campaigns WHERE id='${CAMP}'`)).toBe("approved");
    sql(`UPDATE invitation_campaigns SET state='paused' WHERE id='${CAMP}'`);
    expect(invite()).toContain("not approved");
    sql(`UPDATE invitation_campaigns SET state='approved' WHERE id='${CAMP}'`);
    sql(`UPDATE invitation_campaigns SET reply_to_email='changed@example.invalid', state='approved' WHERE id='${CAMP}'`);
    expect(sql(`SELECT state||'|'||COALESCE(approved_at::text,'none') FROM invitation_campaigns WHERE id='${CAMP}'`)).toBe("draft|none");
    expect(invite()).toContain("not approved");
  });

  it("another firm cannot read this campaign's report, and no signed-in role can reach the tables", () => {
    expect(fails(`SELECT invitation_campaign_summary('${CAMP}','${FIRM2}')`)).toContain("Campaign not found");
    expect(JSON.parse(sql(`SELECT invitation_campaign_summary('${CAMP}','${FIRM}')`)).capacity).toBe(10);
    expect(sql(`SELECT bool_or(has_table_privilege(r, t, 'SELECT')) FROM unnest(ARRAY['anon','authenticated']) r, unnest(ARRAY['invitation_firms','invitation_campaigns','invitation_households','invitation_recipients','invitation_sends','invitation_claim_invites']) t`)).toBe("f");
    expect(sql(`SELECT has_function_privilege('authenticated','reserve_invitation_households(uuid,text,uuid,jsonb)','EXECUTE') OR has_function_privilege('authenticated','invitation_campaign_summary(uuid,uuid)','EXECUTE')`)).toBe("f");
  });
});
