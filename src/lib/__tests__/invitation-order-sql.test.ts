import { execFile, execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { promisify } from "node:util";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

// Disposable loopback-only PostgreSQL (docs/release-candidates/run-focused-worker-tests.sh).
// Own throwaway database "ord"; never a hosted database. All buyers and offices are fictional.
const base = ["-h", "/tmp/worker-local-pg/socket", "-p", "55439", "-U", "local_worker", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"];
const args = [...base, "-d", "ord"];
const sql = (q: string) => execFileSync("psql", [...args, "-c", q], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const fails = (q: string) => { try { sql(q); return ""; } catch (e: any) { return String(e.stderr ?? e.message); } };
const run = promisify(execFile);
const count = (q: string) => Number(sql(`SELECT count(*) FROM ${q}`));

const order = (session: string, pkg: string, office: string, live = false) =>
  sql(`INSERT INTO invitation_package_orders(package_key,office_type,buyer_name,buyer_email,office_name,livemode,price_cents,stripe_session_id)
       SELECT key,'${office}','Pat Example','pat@example.invalid','Fictional ${office} office',${live},price_cents,'${session}' FROM invitation_packages WHERE key='${pkg}' RETURNING id`);
const finalize = (session: string, paidAt = "2026-12-10T03:30:00Z") =>
  `SELECT finalize_invitation_package_order('${session}','pi_${session}',NULL,'usd','${paidAt}')`;
const row = (session: string) => sql(`SELECT concat_ws('|',status,term_starts_on,term_ends_on,amount_paid_cents) FROM invitation_package_orders WHERE stripe_session_id='${session}'`);
const campaignOf = (session: string) => sql(`SELECT campaign_id FROM invitation_package_orders WHERE stripe_session_id='${session}'`);

beforeAll(() => {
  execFileSync("psql", [...base, "-d", "postgres", "-c", "DROP DATABASE IF EXISTS ord"], { stdio: "pipe" });
  execFileSync("psql", [...base, "-d", "postgres", "-c", "CREATE DATABASE ord"], { stdio: "pipe" });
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
    CREATE FUNCTION lender_seat_limit(_org_id uuid) RETURNS integer LANGUAGE sql STABLE AS $f$
      SELECT COALESCE(o.seat_limit, pt.seat_limit, 1) FROM lender_orgs o LEFT JOIN plan_tiers pt ON pt.key = o.plan_key WHERE o.id = _org_id $f$;`);
  sql(readFileSync("src/lib/invitation-campaign-migration.sql", "utf8"));
  sql(readFileSync("src/lib/invitation-package-migration.sql", "utf8"));
  sql(readFileSync("src/lib/invitation-order-migration.sql", "utf8"));
});

beforeEach(() => {
  sql(`DELETE FROM invitation_package_orders; DELETE FROM invitation_campaigns; DELETE FROM invitation_firms;`);
});

describe("Christmas package purchases (local PostgreSQL)", () => {
  it("the SQL tested here is the SQL that ships", () => {
    const shipped = readdirSync("drizzle/migrations").find((f) => f.endsWith("_invitation_package_orders.sql"));
    expect(shipped).toBeTruthy();
    expect(readFileSync(`drizzle/migrations/${shipped}`, "utf8").trim()).toBe(readFileSync("src/lib/invitation-order-migration.sql", "utf8").trim());
  });

  it("nothing is granted before payment is confirmed", () => {
    order("cs_a", "starter", "title");
    expect(row("cs_a")).toBe("pending");
    expect(count("invitation_campaigns")).toBe(0);
  });

  it("a confirmed payment starts a 12-month term on the Eastern payment date", () => {
    order("cs_a", "client_gift", "lender");
    sql(finalize("cs_a")); // 03:30 UTC on Dec 10 is still Dec 9 in Eastern time
    expect(row("cs_a")).toBe("paid|2026-12-09|2027-12-09|99700");
    expect(sql(`SELECT concat_ws('|',c.package_key,c.term_starts_on,c.expires_on,c.launch_date IS NULL,c.state,c.household_capacity,f.office_type,c.review_records_allowed)
                  FROM invitation_campaigns c JOIN invitation_firms f ON f.id=c.firm_id WHERE c.id='${campaignOf("cs_a")}'`))
      .toBe("client_gift|2026-12-09|2027-12-09|t|draft|1000|lender|100");
  });

  it("repeated and simultaneous confirmations create one purchase, one office and one campaign", async () => {
    order("cs_a", "plus", "attorney");
    await Promise.all(Array.from({ length: 6 }, () => run("psql", [...args, "-c", finalize("cs_a")])));
    sql(finalize("cs_a", "2027-03-01T12:00:00Z")); // a late replay never moves the term
    expect(count("invitation_package_orders")).toBe(1);
    expect(count("invitation_firms")).toBe(1);
    expect(count("invitation_campaigns")).toBe(1);
    expect(row("cs_a")).toBe("paid|2026-12-09|2027-12-09|199700");
  });

  it("the launch date is scheduling only for a purchase; earlier campaigns keep the launch-date term", () => {
    order("cs_a", "starter", "title");
    sql(finalize("cs_a"));
    sql(`UPDATE invitation_campaigns SET launch_date='2027-01-15' WHERE id='${campaignOf("cs_a")}'`);
    expect(sql(`SELECT expires_on FROM invitation_campaigns WHERE id='${campaignOf("cs_a")}'`)).toBe("2027-12-09");
    sql(`INSERT INTO invitation_firms(id,name,office_type) VALUES ('00000000-0000-4000-8000-000000000001','Earlier office','title');
         INSERT INTO invitation_campaigns(firm_id,name,household_capacity,package_key,launch_date) VALUES ('00000000-0000-4000-8000-000000000001','Earlier',5,'starter','2027-01-15')`);
    expect(sql(`SELECT expires_on FROM invitation_campaigns WHERE name='Earlier'`)).toBe("2028-01-15");
  });

  it("importing a list uses none of the activation allowance", () => {
    order("cs_a", "starter", "title");
    sql(finalize("cs_a"));
    const people = ["A", "B", "C"].map((k) => ({ import_key: `k-${k}`, name: `Person ${k}`, email: `${k.toLowerCase()}@example.invalid`, address_line1: `${k} Test Lane`, zip: "30301", address_key: `${k.toLowerCase()} test ln|30301` }));
    sql(`SELECT reserve_invitation_households('${campaignOf("cs_a")}','firm',NULL,'${JSON.stringify(people)}'::jsonb)`);
    expect(JSON.parse(sql(`SELECT invitation_campaign_summary('${campaignOf("cs_a")}')`)))
      .toMatchObject({ unique_households: 3, activations: 0, activation_allowance: 500, activations_remaining: 500 });
  });

  it("Plus has two waves on one allowance; Starter has one", () => {
    order("cs_p", "plus", "lender");
    order("cs_s", "starter", "lender");
    sql(finalize("cs_p"));
    sql(finalize("cs_s"));
    sql(`UPDATE invitation_campaigns SET current_wave=2 WHERE id='${campaignOf("cs_p")}'`);
    expect(JSON.parse(sql(`SELECT invitation_campaign_summary('${campaignOf("cs_p")}')`))).toMatchObject({ waves: 2, current_wave: 2, activation_allowance: 2500 });
    expect(fails(`UPDATE invitation_campaigns SET current_wave=2 WHERE id='${campaignOf("cs_s")}'`)).toContain("1 invitation wave");
  });

  it("Admin can move a purchase to an existing office, but not once a list is imported", () => {
    order("cs_a", "starter", "title");
    sql(finalize("cs_a"));
    const target = "00000000-0000-4000-8000-000000000002";
    sql(`INSERT INTO invitation_firms(id,name,office_type) VALUES ('${target}','Existing Title Co','title')`);
    sql(`SELECT assign_invitation_package_order_office((SELECT id FROM invitation_package_orders),'${target}')`);
    expect(sql(`SELECT c.firm_id = o.firm_id AND o.firm_id='${target}' FROM invitation_package_orders o JOIN invitation_campaigns c ON c.id=o.campaign_id`)).toBe("t");
    sql(`SELECT reserve_invitation_households('${campaignOf("cs_a")}','firm',NULL,'[{"import_key":"k","name":"P","email":"p@example.invalid","address_line1":"1 Test Lane","zip":"30301","address_key":"1 test ln|30301"}]'::jsonb)`);
    expect(fails(`SELECT assign_invitation_package_order_office((SELECT id FROM invitation_package_orders),'${target}')`)).toContain("already has a homeowner list");
  });

  it("purchases are unreachable for signed-in and anonymous users", () => {
    expect(sql(`SELECT bool_or(has_table_privilege(r,'invitation_package_orders','SELECT')) FROM unnest(ARRAY['anon','authenticated']) r`)).toBe("f");
    expect(sql(`SELECT bool_or(has_function_privilege(r,'finalize_invitation_package_order(text,text,integer,text,timestamptz)','EXECUTE')) FROM unnest(ARRAY['anon','authenticated']) r`)).toBe("f");
  });
});
