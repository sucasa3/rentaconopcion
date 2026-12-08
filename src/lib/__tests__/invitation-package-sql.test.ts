import { execFile, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

// Disposable loopback-only PostgreSQL (docs/release-candidates/run-focused-worker-tests.sh).
// Own throwaway database "pkg"; never a hosted database. All people and offices are fictional.
const base = ["-h", "/tmp/worker-local-pg/socket", "-p", "55439", "-U", "local_worker", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"];
const args = [...base, "-d", "pkg"];
const sql = (q: string) => execFileSync("psql", [...args, "-c", q], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const fails = (q: string) => { try { sql(q); return ""; } catch (e: any) { return String(e.stderr ?? e.message); } };
const run = promisify(execFile);
const count = (q: string) => Number(sql(`SELECT count(*) FROM ${q}`));
const json = (q: string) => JSON.parse(sql(q));

const U = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const TITLE = U(1), LENDER = U(2), ATTORNEY = U(3), LEGACY = U(4);
const CAMP = U(10), LCAMP = U(11), ACAMP = U(12), OLD = U(13);
const ORG = U(20), BIG_ORG = U(21), AGENT_ORG = U(22), ADMIN = U(30);
const TITLE_USER = U(40), ATTORNEY_USER = U(41), LENDER_USER = U(42), STRANGER = U(43);
const HOME = (n: number) => U(0x100 + n);

const person = (k: string) => ({ import_key: `k-${k}`, name: `Person ${k}`, email: `${k.toLowerCase()}@example.invalid`, address_line1: `${k} Test Lane`, zip: "30301", address_key: `${k.toLowerCase()} test ln|30301` });
const reserve = (camp: string, rows: unknown[]) =>
  json(`SELECT reserve_invitation_households('${camp}','firm',NULL,'${JSON.stringify(rows)}'::jsonb)`);
const household = (k: string, camp = CAMP) => sql(`SELECT id FROM invitation_households WHERE campaign_id='${camp}' AND email_key='${k.toLowerCase()}@example.invalid'`);
/** A verified claim with a confirmed home, ready to activate on the homeowner's first maintenance entry. */
const claim = (k: string, user: string, camp = CAMP) =>
  sql(`INSERT INTO invitation_claim_invites(org_id,created_by,email,nonce,expires_at,campaign_id,household_id,claimed_at,claimed_by,home_confirmed_at)
       VALUES ('${TITLE}','${ADMIN}','${k.toLowerCase()}@example.invalid','n-${k}-${Math.random()}',now()+interval '14 days','${camp}','${household(k, camp)}',now(),'${user}',now())`);
const maintain = (user: string) => `INSERT INTO home_component_service_log(user_id,action) VALUES ('${user}','serviced')`;
const summary = (camp = CAMP) => json(`SELECT invitation_campaign_summary('${camp}')`);
const allowance = (pkg: string, n: number) => sql(`UPDATE invitation_packages SET activation_allowance=${n} WHERE key='${pkg}'`);

beforeAll(() => {
  execFileSync("psql", [...base, "-d", "postgres", "-c", "DROP DATABASE IF EXISTS pkg"], { stdio: "pipe" });
  execFileSync("psql", [...base, "-d", "postgres", "-c", "CREATE DATABASE pkg"], { stdio: "pipe" });
  sql(`DO $$ BEGIN
      IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
      IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF; END $$;
    CREATE TABLE plan_tiers(key text PRIMARY KEY, seat_limit integer);
    CREATE TABLE lender_orgs(id uuid PRIMARY KEY, org_type text NOT NULL, seat_limit integer, plan_key text);
    CREATE TABLE lender_members(lender_org_id uuid NOT NULL, user_id uuid NOT NULL);
    CREATE TABLE lender_portfolios(id uuid PRIMARY KEY, lender_org_id uuid NOT NULL);
    CREATE TABLE lender_portfolio_clients(id uuid PRIMARY KEY, portfolio_id uuid NOT NULL, archived_at timestamptz);
    CREATE TABLE homeowner_claim_invites(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), client_id uuid NOT NULL, org_id uuid NOT NULL, created_by uuid NOT NULL,
      email text NOT NULL, nonce text NOT NULL, expires_at timestamptz NOT NULL, claimed_at timestamptz, claimed_by uuid, activated_at timestamptz);
    CREATE TABLE home_component_service_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, entered_by_role text, entered_by_user_id uuid, action text NOT NULL, serviced_on date);
    -- The seat rule exactly as it stood before this change.
    CREATE FUNCTION lender_seat_limit(_org_id uuid) RETURNS integer LANGUAGE sql STABLE AS $f$
      SELECT COALESCE(o.seat_limit, pt.seat_limit, 1) FROM lender_orgs o LEFT JOIN plan_tiers pt ON pt.key = o.plan_key WHERE o.id = _org_id $f$;`);
  sql(readFileSync("src/lib/invitation-campaign-migration.sql", "utf8"));
  // A campaign and an activation that existed before the package change.
  sql(`INSERT INTO invitation_firms(id,name) VALUES ('${LEGACY}','Earlier Fictional Firm');
       INSERT INTO invitation_campaigns(id,firm_id,name,household_capacity) VALUES ('${OLD}','${LEGACY}','Earlier test',5);`);
  reserve(OLD, [person("Old")]);
  sql(`INSERT INTO invitation_claim_invites(org_id,created_by,email,nonce,expires_at,campaign_id,household_id,claimed_at,claimed_by,home_confirmed_at,activated_at)
       VALUES ('${LEGACY}','${ADMIN}','old@example.invalid','n',now(),'${OLD}','${household("Old", OLD)}',now(),'${HOME(90)}',now(),now() - interval '3 days')`);
  sql(readFileSync("src/lib/invitation-package-migration.sql", "utf8"));
});

beforeEach(() => {
  sql(`DELETE FROM invitation_campaigns WHERE id <> '${OLD}'; DELETE FROM invitation_firms WHERE id <> '${LEGACY}';
    DELETE FROM home_component_service_log; DELETE FROM lender_members; DELETE FROM lender_orgs; DELETE FROM plan_tiers;
    UPDATE invitation_packages SET activation_allowance = CASE key WHEN 'starter' THEN 500 WHEN 'client_gift' THEN 1000 ELSE 2500 END;
    INSERT INTO plan_tiers VALUES ('solo',1),('branch',5);
    INSERT INTO lender_orgs VALUES ('${ORG}','lender',NULL,'solo'),('${BIG_ORG}','lender',NULL,'branch'),('${AGENT_ORG}','agent',NULL,NULL);
    INSERT INTO lender_members VALUES ('${ORG}','${LENDER_USER}');
    INSERT INTO invitation_firms(id,name,office_type,lender_org_id) VALUES
      ('${TITLE}','Fictional Title Co','title',NULL),('${LENDER}','Fictional Mortgage Branch','lender','${ORG}'),('${ATTORNEY}','Fictional Closing Attorney','attorney',NULL);
    INSERT INTO invitation_firm_members(firm_id,user_id) VALUES ('${TITLE}','${TITLE_USER}'),('${ATTORNEY}','${ATTORNEY_USER}');
    INSERT INTO invitation_campaigns(id,firm_id,name,household_capacity,package_key,launch_date) VALUES
      ('${CAMP}','${TITLE}','Title gift',10,'starter',current_date),
      ('${LCAMP}','${LENDER}','Branch gift',10,'client_gift',current_date),
      ('${ACAMP}','${ATTORNEY}','Attorney gift',10,'plus',current_date);`);
});

describe("Christmas packages (local PostgreSQL)", () => {
  it("defines the three packages once, with the agreed prices, allowances and waves", () => {
    expect(sql(`SELECT string_agg(concat_ws('|',key,price_cents,activation_allowance,waves,term_months,lender_staff_users,lender_review_records), ',' ORDER BY sort_order) FROM invitation_packages`))
      .toBe("starter|59700|500|1|12|2|0,client_gift|99700|1000|1|12|2|100,plus|199700|2500|2|12|2|100");
  });

  it("the term ends twelve calendar months after the agreed launch date", () => {
    sql(`UPDATE invitation_campaigns SET launch_date='2026-12-15' WHERE id='${CAMP}'`);
    expect(sql(`SELECT expires_on FROM invitation_campaigns WHERE id='${CAMP}'`)).toBe("2027-12-15");
  });

  it("an earlier campaign keeps its records and waits for Admin review: no package or office type is guessed", () => {
    expect(sql(`SELECT concat_ws('|', COALESCE(f.office_type,'none'), COALESCE(c.package_key,'none'), c.household_capacity, c.current_wave) FROM invitation_campaigns c JOIN invitation_firms f ON f.id=c.firm_id WHERE c.id='${OLD}'`)).toBe("none|none|5|1");
    expect(summary(OLD)).toMatchObject({ capacity: 5, unique_households: 1, activations: 1, activation_allowance: null, activations_remaining: null });
    expect(fails(`UPDATE invitation_campaigns SET package_key='starter' WHERE id='${OLD}'`)).toContain("Set the office type");
    // Still works exactly as before while unassigned.
    reserve(OLD, [person("Later")]);
    claim("Later", HOME(91), OLD);
    sql(maintain(HOME(91)));
    expect(summary(OLD).activations).toBe(2);
  });

  it("importing reserves intake only and never uses a completed activation", () => {
    sql(`UPDATE invitation_campaigns SET household_capacity=3 WHERE id='${CAMP}'`);
    const out = reserve(CAMP, ["A", "B", "C", "D"].map(person));
    expect(out.outcomes).toEqual({ eligible: 3, waiting_capacity: 1 });
    expect(summary()).toMatchObject({ unique_households: 3, capacity: 3, remaining: 0, activations: 0, activation_allowance: 500, activations_remaining: 500 });
    expect(reserve(CAMP, ["A", "B", "C", "D"].map(person)).outcomes).toEqual({ repeat: 4 });
    expect(count(`invitation_households WHERE campaign_id='${CAMP}'`)).toBe(3);
  });

  it("homeowners competing for the final slot never pass the allowance, and every maintenance entry is kept", async () => {
    allowance("starter", 2);
    const people = ["A", "B", "C", "D", "E", "F"];
    reserve(CAMP, people.map(person));
    people.forEach((k, i) => claim(k, HOME(i)));
    await Promise.all(people.map((_, i) => run("psql", [...args, "-c", maintain(HOME(i))])));
    expect(count("home_component_service_log")).toBe(6);
    expect(count(`invitation_households WHERE campaign_id='${CAMP}' AND activated_at IS NOT NULL`)).toBe(2);
    expect(count(`invitation_claim_invites WHERE campaign_id='${CAMP}' AND activated_at IS NOT NULL`)).toBe(2);
    expect(summary()).toMatchObject({ activations: 2, activations_remaining: 0, not_counted: { allowance_reached: 4 } });
  });

  it("one household counts once across several links, repeated entries and both waves", () => {
    allowance("plus", 2);
    reserve(ACAMP, [person("A")]);
    claim("A", HOME(1), ACAMP);
    claim("A", HOME(1), ACAMP);
    sql(maintain(HOME(1)));
    sql(maintain(HOME(1)));
    expect(summary(ACAMP).activations).toBe(1);
    expect(count(`invitation_claim_invites WHERE campaign_id='${ACAMP}' AND activated_at IS NOT NULL`)).toBe(2);

    sql(`UPDATE invitation_campaigns SET current_wave=2 WHERE id='${ACAMP}'`);
    // The same household listed again in wave two is not a new household.
    const again = reserve(ACAMP, [{ ...person("A"), import_key: "wave2-A" }, person("B"), person("C")]);
    expect(again.outcomes).toEqual({ duplicate: 1, eligible: 2 });
    expect(sql(`SELECT string_agg(email_key||':'||wave, ',' ORDER BY email_key) FROM invitation_households WHERE campaign_id='${ACAMP}'`))
      .toBe("a@example.invalid:1,b@example.invalid:2,c@example.invalid:2");
    claim("A", HOME(1), ACAMP);
    claim("B", HOME(2), ACAMP);
    claim("C", HOME(3), ACAMP);
    sql(maintain(HOME(1)));
    sql(maintain(HOME(2)));
    sql(maintain(HOME(3)));
    // Both waves draw on one shared allowance of two.
    expect(summary(ACAMP)).toMatchObject({ activations: 2, waves: 2, current_wave: 2, by_wave: { "1": 1, "2": 2 }, not_counted: { allowance_reached: 1 } });
  });

  it("only Plus has a second wave, and a campaign never returns to an earlier one", () => {
    expect(fails(`UPDATE invitation_campaigns SET current_wave=2 WHERE id='${CAMP}'`)).toContain("1 invitation wave");
    expect(fails(`UPDATE invitation_campaigns SET current_wave=2 WHERE id='${LCAMP}'`)).toContain("1 invitation wave");
    expect(fails(`UPDATE invitation_campaigns SET current_wave=3 WHERE id='${ACAMP}'`)).toContain("2 invitation wave");
    sql(`UPDATE invitation_campaigns SET current_wave=2 WHERE id='${ACAMP}'`);
    expect(fails(`UPDATE invitation_campaigns SET current_wave=1 WHERE id='${ACAMP}'`)).toContain("earlier wave");
  });

  it("the reminder stays with the household's original wave", () => {
    sql(`UPDATE invitation_campaigns SET sender_name='Fictional', reply_to_email='hello@example.invalid', copy_version='v1' WHERE id='${ACAMP}';
         UPDATE invitation_campaigns SET state='approved', approved_by='${ADMIN}' WHERE id='${ACAMP}'`);
    reserve(ACAMP, [person("A")]);
    const h = household("A", ACAMP);
    sql(`INSERT INTO invitation_sends(campaign_id,household_id,kind,status,provider_accepted_at) VALUES ('${ACAMP}','${h}','invitation','accepted',now() - interval '6 days')`);
    sql(`UPDATE invitation_campaigns SET current_wave=2 WHERE id='${ACAMP}'`);
    expect(sql(`SELECT state FROM invitation_campaigns WHERE id='${ACAMP}'`)).toBe("approved");
    sql(`INSERT INTO invitation_sends(campaign_id,household_id,kind) VALUES ('${ACAMP}','${h}','reminder')`);
    expect(sql(`SELECT string_agg(s.kind||':'||hh.wave, ',' ORDER BY s.kind) FROM invitation_sends s JOIN invitation_households hh ON hh.id=s.household_id`)).toBe("invitation:1,reminder:1");
    // Wave two cannot invite the same household a second time.
    expect(fails(`INSERT INTO invitation_sends(campaign_id,household_id,kind) VALUES ('${ACAMP}','${h}','invitation')`)).toContain("invitation_sends_one_per_kind");
  });

  it("after the term ends a new activation is not counted, the maintenance entry is kept and earlier activations remain", () => {
    reserve(CAMP, ["A", "B"].map(person));
    claim("A", HOME(1));
    sql(maintain(HOME(1)));
    sql(`UPDATE invitation_campaigns SET launch_date = current_date - interval '12 months' WHERE id='${CAMP}'`);
    expect(summary().term_ended).toBe(true);
    claim("B", HOME(2));
    sql(maintain(HOME(2)));
    expect(count(`home_component_service_log WHERE user_id='${HOME(2)}'`)).toBe(1);
    expect(summary()).toMatchObject({ activations: 1, not_counted: { term_ended: 1 } });
    expect(sql(`SELECT activation_blocked FROM invitation_households WHERE id='${household("B")}'`)).toBe("term_ended");
    // The day before the term ends still counts.
    sql(`UPDATE invitation_campaigns SET launch_date = current_date - interval '12 months' + interval '1 day' WHERE id='${CAMP}'`);
    sql(maintain(HOME(2)));
    expect(summary()).toMatchObject({ activations: 2, not_counted: {}, term_ended: false });
  });

  it("a lender package gives two staff seats through the seat rule and never lowers a larger plan", () => {
    expect(sql(`SELECT lender_seat_limit('${ORG}')`)).toBe("2");
    sql(`UPDATE invitation_campaigns SET launch_date = current_date - interval '13 months' WHERE id='${LCAMP}'`);
    expect(sql(`SELECT lender_seat_limit('${ORG}')`)).toBe("1");
    sql(`UPDATE invitation_firms SET lender_org_id='${BIG_ORG}' WHERE id='${LENDER}'; UPDATE invitation_campaigns SET launch_date = current_date WHERE id='${LCAMP}'`);
    expect(sql(`SELECT lender_seat_limit('${BIG_ORG}')||','||lender_seat_limit('${ORG}')`)).toBe("5,1");
  });

  it("only a lender office can be linked, and only to a lender organization", () => {
    expect(fails(`UPDATE invitation_firms SET lender_org_id='${BIG_ORG}' WHERE id='${TITLE}'`)).toContain("invitation_firms_lender_link");
    expect(fails(`UPDATE invitation_firms SET lender_org_id='${AGENT_ORG}' WHERE id='${LENDER}'`)).toContain("Lender organization not found");
    expect(fails(`INSERT INTO invitation_firms(name,office_type,lender_org_id) VALUES ('Second branch','lender','${ORG}')`)).toContain("invitation_firms_lender_org_key");
  });

  it("the borrower-review entitlement is stored apart from homeowner capacity", () => {
    const row = (id: string) => sql(`SELECT review_records_allowed||'/'||review_records_used||'/'||household_capacity FROM invitation_campaigns WHERE id='${id}'`);
    expect(row(LCAMP)).toBe("100/0/10");
    expect(row(ACAMP)).toBe("0/0/10"); // Plus, but not a lender
    sql(`UPDATE invitation_campaigns SET package_key='starter' WHERE id='${LCAMP}'`);
    expect(row(LCAMP)).toBe("0/0/10");
    sql(`UPDATE invitation_campaigns SET package_key='plus' WHERE id='${LCAMP}'`);
    expect(row(LCAMP)).toBe("100/0/10");
    expect(fails(`UPDATE invitation_campaigns SET review_records_used=101 WHERE id='${LCAMP}'`)).toContain("no borrower-review entitlement left");
    sql(`UPDATE invitation_campaigns SET review_records_used=100 WHERE id='${LCAMP}'`);
    expect(row(LCAMP)).toBe("100/100/10");
    expect(fails(`UPDATE invitation_campaigns SET review_records_used=1 WHERE id='${ACAMP}'`)).toContain("no borrower-review entitlement left");
  });

  it("an office sees only its own campaign totals, and nothing about individual homeowners", () => {
    reserve(CAMP, ["A", "B"].map(person));
    reserve(ACAMP, [person("Z")]);
    claim("A", HOME(1));
    sql(maintain(HOME(1)));
    const totals = (user: string) => json(`SELECT invitation_office_totals('${user}')`);
    expect(totals(TITLE_USER)).toEqual([{
      campaign_id: CAMP, campaign: "Title gift", office: "Fictional Title Co", office_type: "title",
      households_invited: 0, households_activated: 1, activation_allowance: 500,
      term_ends: sql(`SELECT expires_on FROM invitation_campaigns WHERE id='${CAMP}'`),
    }]);
    expect(JSON.stringify(totals(TITLE_USER))).not.toMatch(/example\.invalid|Test Lane|Person/);
    expect(totals(ATTORNEY_USER).map((t: any) => t.campaign_id)).toEqual([ACAMP]);
    expect(totals(LENDER_USER).map((t: any) => t.campaign_id)).toEqual([LCAMP]);
    expect(totals(STRANGER)).toEqual([]);
    expect(json(`SELECT invitation_office_totals(NULL)`)).toEqual([]);
    // A lender member of another organization sees nothing of this branch.
    sql(`INSERT INTO lender_members VALUES ('${BIG_ORG}','${STRANGER}')`);
    expect(totals(STRANGER)).toEqual([]);
    // Membership of an unassigned (earlier) firm grants nothing until Admin sets its office type.
    sql(`INSERT INTO invitation_firm_members(firm_id,user_id) VALUES ('${LEGACY}','${STRANGER}')`);
    expect(totals(STRANGER)).toEqual([]);
    sql(`DELETE FROM invitation_firm_members WHERE firm_id='${LEGACY}'`);
  });

  it("no signed-in or anonymous role can reach the new tables or functions directly", () => {
    expect(sql(`SELECT bool_or(has_table_privilege(r, t, 'SELECT')) FROM unnest(ARRAY['anon','authenticated']) r, unnest(ARRAY['invitation_packages','invitation_firm_members','invitation_households','invitation_campaigns']) t`)).toBe("f");
    expect(sql(`SELECT bool_or(has_function_privilege(r, f, 'EXECUTE')) FROM unnest(ARRAY['anon','authenticated']) r, unnest(ARRAY['invitation_office_totals(uuid)','invitation_campaign_summary(uuid,uuid)','tg_invitation_claim_activation()']) f`)).toBe("f");
  });
});
