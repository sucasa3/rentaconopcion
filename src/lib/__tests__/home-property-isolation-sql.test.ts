import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { beforeAll, describe, expect, it } from "vitest";
import { propertyKey } from "@/lib/homeowner-facts";

// Disposable loopback-only PostgreSQL (docs/release-candidates/run-focused-worker-tests.sh).
// Own throwaway database "homeiso"; never a hosted database. All people and homes are fictional.
// The fixture is built from the numbered migrations that created the live objects, then the
// unapplied Stage 1 review file is loaded on top (twice, to prove it is repeatable).
const STAGE1 = "docs/release-candidates/home-property-isolation-stage1.sql";
const base = ["-h", "/tmp/worker-local-pg/socket", "-p", "55439", "-U", "local_worker", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"];
const args = [...base, "-d", "homeiso"];
const sql = (q: string) => execFileSync("psql", [...args, "-c", q], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const file = (path: string) => execFileSync("psql", [...args, "-f", path], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
const fails = (q: string) => { try { sql(q); return ""; } catch (e: any) { return String(e.stderr ?? e.message); } };
const run = promisify(execFile);
const count = (q: string) => Number(sql(`SELECT count(*) FROM ${q}`));
const lit = (v: string | number | null) => (v === null ? "NULL" : typeof v === "number" ? String(v) : `'${v.replace(/'/g, "''")}'`);
/** Run as a signed-in user, exactly as the Data API would (role + verified subject). */
const signedIn = (uid: string, q: string) => `SET ROLE authenticated; SET request.jwt.claim.sub='${uid}'; ${q}`;
const as = (uid: string, q: string) => JSON.parse(sql(signedIn(uid, q)));

const U = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const OWNER = U(1), OTHER = U(2), AGENT = U(3), OUTSIDE_AGENT = U(4), LEGACY = U(5), NO_HOME = U(6);
const CLAIMER = U(7), GIFTED = U(8), MOVER = U(9), PLANNER = U(10), ROLLBACK = U(11), ADMIN = U(12);
const ORG = U(20), ORG2 = U(21), BOOK = U(30), BOOK2 = U(31), CLIENT = U(40), CLIENT_LEGACY = U(41), CLIENT_CLAIM = U(42);
const FIRM = U(50), CAMP = U(51);

const HOME1 = ["12 Oak St. #4", "Roswell", "GA", "30076"] as const;
const HOME2 = ["900 Pine Ave", "Alpharetta", "GA", "30009"] as const;
const KEY1 = propertyKey([...HOME1]);
const KEY2 = propertyKey([...HOME2]);
const moveTo = (uid: string, home: readonly string[]) =>
  sql(`UPDATE profiles SET address=${lit(home[0]!)}, city=${lit(home[1]!)}, state=${lit(home[2]!)}, zip=${lit(home[3]!)} WHERE id='${uid}'`);

type SaveOpts = { org?: string | null; action?: string; year?: number | null; on?: string | null };
const saveQ = (home: string, key: string | null, component: string, expected: number | null, o: SaveOpts = {}) =>
  `SELECT save_home_system_for_property('${home}', ${lit(key)}, ${lit(component)}, ${o.org ? `'${o.org}'` : "NULL"}, ${lit(expected)},
     ${lit(o.action ?? "replaced")}, ${lit(o.year ?? 2020)}, ${lit(o.on ?? null)}, NULL, NULL, NULL, NULL, NULL)`;
const save = (actor: string, home: string, key: string | null, component: string, expected: number | null, o: SaveOpts = {}) =>
  as(actor, saveQ(home, key, component, expected, o));
const legacySave = (uid: string, component: string, expected: number, action = "replaced") =>
  as(uid, `SELECT save_home_system('${uid}', ${lit(component)}, NULL, ${expected}, ${lit(action)}, 2015, NULL, NULL, NULL, NULL, NULL, NULL)`);
const remove = (uid: string, id: string, key: string | null, expected: number) =>
  as(uid, `SELECT delete_home_system_entry_for_property('${id}', ${lit(key)}, ${expected})`);
const agentRead = (actor: string, org: string, client: string) =>
  as(actor, `SELECT get_home_systems_for_agent_property('${org}', '${client}')`);
const savePlan = (uid: string, key: string | null, hash: string, plan = '{"items":[]}') =>
  as(uid, `SELECT save_home_property_plan(${lit(key)}, ${lit(hash)}, ${lit(plan)}::jsonb, NULL)`);
const setState = (uid: string, key: string | null, item: string, state: string | null) =>
  as(uid, `SELECT set_home_property_plan_state(${lit(key)}, ${lit(item)}, ${lit(state)})`);
const logRows = (uid: string, where = "true") => count(`home_component_service_log WHERE user_id='${uid}' AND ${where}`);
const propVersion = (uid: string, key: string, component: string) =>
  sql(`SELECT version FROM home_system_property_versions WHERE homeowner_user_id='${uid}' AND property_key=${lit(key)} AND component_key=${lit(component)}`);

const LEGACY_FNS = "('save_home_system','delete_home_system_entry','get_home_systems_for_agent','agent_home_system_allowed','tg_claim_activation','tg_invitation_claim_activation')";
const legacyFnHash = () => sql(`SELECT md5(string_agg(pg_get_functiondef(p.oid), '|' ORDER BY p.oid::regprocedure::text)) FROM pg_proc p
  JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ${LEGACY_FNS}`);
const legacyDataHash = () => sql(`SELECT md5(concat_ws('|',
  (SELECT string_agg((to_jsonb(l) - 'property_key')::text, ',' ORDER BY l.id) FROM home_component_service_log l WHERE l.user_id='${LEGACY}'),
  (SELECT string_agg((to_jsonb(c) - 'property_key')::text, ',' ORDER BY c.id) FROM home_system_changes c WHERE c.homeowner_user_id='${LEGACY}'),
  (SELECT string_agg(to_jsonb(v)::text, ',' ORDER BY v.component_key) FROM home_system_versions v WHERE v.homeowner_user_id='${LEGACY}'),
  (SELECT string_agg(to_jsonb(p)::text, ',' ORDER BY p.id) FROM home_plans p WHERE p.user_id='${LEGACY}'),
  (SELECT string_agg(to_jsonb(s)::text, ',' ORDER BY s.id) FROM home_plan_state s WHERE s.user_id='${LEGACY}')))`);
const legacyPolicyHash = () => sql(`SELECT md5(string_agg(tablename||policyname||cmd||roles::text||coalesce(qual,'')||coalesce(with_check,''), '|' ORDER BY tablename, policyname))
  FROM pg_policies WHERE schemaname='public' AND tablename IN ('home_component_service_log','home_system_versions','home_system_changes','home_plans','home_plan_state')`);

let before: { fns: string; data: string; policies: string };
let legacyRoofId = "";

beforeAll(() => {
  execFileSync("psql", [...base, "-d", "postgres", "-c", "DROP DATABASE IF EXISTS homeiso"], { stdio: "pipe" });
  execFileSync("psql", [...base, "-d", "postgres", "-c", "CREATE DATABASE homeiso"], { stdio: "pipe" });
  // Roles, hosted-style default privileges (so every REVOKE in the review file is really exercised),
  // a verified-subject auth.uid(), and the minimum of the surrounding schema.
  sql(`DO $$ BEGIN
      IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
      IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF; END $$;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
    CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $f$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $f$;
    CREATE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN NEW.updated_at := now(); RETURN NEW; END $f$;
    CREATE TABLE profiles(id uuid PRIMARY KEY, user_id uuid, address text, city text, state text, zip text, is_test_account boolean NOT NULL DEFAULT false);
    CREATE TABLE plan_tiers(key text PRIMARY KEY, seat_limit integer);
    CREATE TABLE lender_orgs(id uuid PRIMARY KEY, name text NOT NULL DEFAULT 'Fictional office', org_type text NOT NULL, seat_limit integer, plan_key text);
    CREATE TABLE lender_members(lender_org_id uuid NOT NULL, user_id uuid NOT NULL);
    CREATE TABLE lender_portfolios(id uuid PRIMARY KEY, lender_org_id uuid NOT NULL);
    CREATE TABLE lender_portfolio_clients(id uuid PRIMARY KEY, portfolio_id uuid NOT NULL, homeowner_id uuid, archived_at timestamptz);
    CREATE TABLE homeowner_lender_consents(homeowner_id uuid NOT NULL, lender_org_id uuid NOT NULL, granted_at timestamptz, revoked_at timestamptz);
    CREATE TABLE ghl_sync_queue(entity_id uuid, processed_at timestamptz, last_error text);
    CREATE FUNCTION lender_seat_limit(_org_id uuid) RETURNS integer LANGUAGE sql STABLE AS $f$
      SELECT COALESCE(o.seat_limit, pt.seat_limit, 1) FROM lender_orgs o LEFT JOIN plan_tiers pt ON pt.key = o.plan_key WHERE o.id = _org_id $f$;`);
  for (const path of [
    "supabase/migrations/20260806041416_5f65fca5-0d03-4484-a08d-03e9a637a8eb.sql", // service log
    "supabase/migrations/20260825160938_6c34aee3-5c54-4bde-b3a2-0b0f0c10e13a.sql", // plans + plan state
    "drizzle/migrations/0018_home_system_agent_access.sql",
    "drizzle/migrations/0022_home_system_connection_and_versioned_delete.sql",
    "drizzle/migrations/0052_homeowner_claim_invites.sql",
    "drizzle/migrations/0053_claim_activation_homeowner_only.sql",
    "drizzle/migrations/0056_invitation_campaigns.sql",
    "drizzle/migrations/0057_invitation_campaigns_revoke_user_access.sql",
    "drizzle/migrations/0058_invitation_packages.sql",
    "drizzle/migrations/0060_allow_confirmed_home_system_action.sql",
  ]) file(path);

  const people = [OWNER, OTHER, AGENT, OUTSIDE_AGENT, LEGACY, NO_HOME, CLAIMER, GIFTED, MOVER, PLANNER, ROLLBACK, ADMIN];
  sql(`INSERT INTO auth.users(id) VALUES ${people.map((p) => `('${p}')`).join(",")};
    INSERT INTO profiles(id, user_id, address, city, state, zip) VALUES
      ${[OWNER, OTHER, LEGACY, CLAIMER, GIFTED, MOVER, PLANNER, ROLLBACK].map((p) => `('${p}','${p}',${HOME1.map(lit).join(",")})`).join(",")},
      ('${NO_HOME}','${NO_HOME}','  ',NULL,NULL,NULL);
    INSERT INTO lender_orgs(id, org_type) VALUES ('${ORG}','agent'), ('${ORG2}','agent');
    INSERT INTO lender_members VALUES ('${ORG}','${AGENT}'), ('${ORG2}','${OUTSIDE_AGENT}');
    INSERT INTO lender_portfolios VALUES ('${BOOK}','${ORG}'), ('${BOOK2}','${ORG2}');
    INSERT INTO lender_portfolio_clients(id, portfolio_id, homeowner_id) VALUES
      ('${CLIENT}','${BOOK}','${OWNER}'), ('${CLIENT_LEGACY}','${BOOK}','${LEGACY}'), ('${CLIENT_CLAIM}','${BOOK}','${CLAIMER}');
    INSERT INTO homeowner_lender_consents VALUES ('${OWNER}','${ORG}',now(),NULL), ('${LEGACY}','${ORG}',now(),NULL), ('${CLAIMER}','${ORG}',now(),NULL);
    INSERT INTO home_system_access_grants(homeowner_user_id, org_id) VALUES ('${OWNER}','${ORG}'), ('${LEGACY}','${ORG}'), ('${CLAIMER}','${ORG}');`);

  // History that existed before the change, written through the existing functions.
  expect(legacySave(LEGACY, "roof", 0).ok).toBe(true);
  expect(legacySave(LEGACY, "roof", 1, "serviced").ok).toBe(true);
  expect(legacySave(LEGACY, "hvac", 0, "confirmed").ok).toBe(true);
  sql(signedIn(LEGACY, `INSERT INTO home_plans(user_id, source_hash, plan) VALUES ('${LEGACY}','old','{"items":[]}');
    INSERT INTO home_plan_state(user_id, item_key, state) VALUES ('${LEGACY}','roof','done');`));
  legacyRoofId = sql(`SELECT id FROM home_component_service_log WHERE user_id='${LEGACY}' AND component_key='roof' ORDER BY version DESC LIMIT 1`);

  before = { fns: legacyFnHash(), data: legacyDataHash(), policies: legacyPolicyHash() };
  file(STAGE1);
  file(STAGE1);
});

describe("migration is additive and repeatable", () => {
  it("leaves every earlier row, function and policy exactly as it was", () => {
    expect(legacyDataHash()).toBe(before.data);
    expect(legacyFnHash()).toBe(before.fns);
    expect(legacyPolicyHash()).toBe(before.policies);
    expect(logRows(LEGACY, "property_key IS NOT NULL")).toBe(0);
    expect(count(`home_system_changes WHERE property_key IS NOT NULL`)).toBe(0);
    expect(count("home_system_property_versions") + count("home_property_plans") + count("home_property_plan_state")).toBe(0);
  });

  it("keeps one copy of each added object after a second run", () => {
    expect(count(`pg_policies WHERE schemaname='public' AND tablename IN ('home_system_property_versions','home_property_plans','home_property_plan_state')`)).toBe(3);
    expect(count(`pg_constraint WHERE conname IN ('home_component_service_log_property_key_len','home_system_changes_property_key_len')`)).toBe(2);
    expect(count(`pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN
      ('home_property_key','home_locked_property_key','save_home_system_for_property','delete_home_system_entry_for_property',
       'get_home_systems_for_agent_property','save_home_property_plan','set_home_property_plan_state')`)).toBe(7);
  });

  it("derives the same property key as the app", () => {
    const cases: Array<Array<string | null>> = [
      [...HOME1], [...HOME2], ["  77  Main   St., Apt #2B ", "Atlanta", "GA", "30301"], ["5 Elm Rd", null, "GA", ""], ["1 A St", "", null, null],
    ];
    for (const c of cases) {
      const got = sql(`SELECT home_property_key(${c.map(lit).join(",")})`);
      expect(got).toBe(propertyKey(c));
    }
    expect(KEY1).not.toBe(KEY2);
  });
});

describe("two homes under one owner stay independent", () => {
  it("keeps separate entries, counters and history per home", () => {
    expect(save(OWNER, OWNER, KEY1, "roof", 0)).toEqual({ ok: true, version: 1, kind: "added" });
    expect(save(OWNER, OWNER, KEY1, "roof", 1, { action: "serviced" })).toEqual({ ok: true, version: 2, kind: "updated" });
    moveTo(OWNER, HOME2);
    // The second home starts its own history: nothing carried over from the first.
    expect(save(OWNER, OWNER, KEY2, "roof", 0, { year: 2024 })).toEqual({ ok: true, version: 1, kind: "added" });
    expect(propVersion(OWNER, KEY1, "roof")).toBe("2");
    expect(propVersion(OWNER, KEY2, "roof")).toBe("1");
    expect(logRows(OWNER, `property_key=${lit(KEY1)}`)).toBe(2);
    expect(logRows(OWNER, `property_key=${lit(KEY2)}`)).toBe(1);
    expect(logRows(OWNER, "property_key IS NULL")).toBe(0);
    expect(count(`home_system_changes WHERE homeowner_user_id='${OWNER}' AND property_key=${lit(KEY2)} AND old_value IS NULL`)).toBe(1);
    // Saved values keep the earlier shape: no owner id or property key inside history.
    expect(count(`home_system_changes WHERE homeowner_user_id='${OWNER}' AND (new_value ? 'property_key' OR new_value ? 'user_id')`)).toBe(0);
    // The account-level counter the earlier functions use is not touched by the new ones.
    expect(count(`home_system_versions WHERE homeowner_user_id='${OWNER}'`)).toBe(0);
  });

  it("refuses a save or delete that names the home the owner has left", () => {
    const rows = logRows(OWNER);
    expect(save(OWNER, OWNER, KEY1, "roof", 2)).toEqual({ ok: false, error: "stale_property" });
    expect(save(OWNER, OWNER, null, "roof", 1)).toEqual({ ok: false, error: "stale_property" });
    expect(save(OWNER, OWNER, "somebody else's address", "roof", 1)).toEqual({ ok: false, error: "stale_property" });
    const oldEntry = sql(`SELECT id FROM home_component_service_log WHERE user_id='${OWNER}' AND property_key=${lit(KEY1)} LIMIT 1`);
    expect(remove(OWNER, oldEntry, KEY1, 2)).toEqual({ ok: false, error: "stale_property" });
    // Naming the current home does not let an entry from the other home be removed.
    expect(remove(OWNER, oldEntry, KEY2, 1)).toEqual({ ok: false, error: "wrong_property" });
    expect(logRows(OWNER)).toBe(rows);
    expect(propVersion(OWNER, KEY1, "roof")).toBe("2");
  });

  it("returns to the first home with its own history intact", () => {
    moveTo(OWNER, HOME1);
    expect(save(OWNER, OWNER, KEY1, "roof", 2, { action: "serviced" })).toEqual({ ok: true, version: 3, kind: "updated" });
    expect(propVersion(OWNER, KEY2, "roof")).toBe("1");
  });

  it("refuses a stale version and writes nothing", () => {
    const rows = logRows(OWNER);
    expect(save(OWNER, OWNER, KEY1, "roof", 1)).toEqual({ ok: false, error: "conflict", version: 3 });
    expect(save(OWNER, OWNER, KEY1, "roof", null)).toEqual({ ok: false, error: "conflict", version: 3 });
    const entry = sql(`SELECT id FROM home_component_service_log WHERE user_id='${OWNER}' AND property_key=${lit(KEY1)} ORDER BY version DESC LIMIT 1`);
    expect(remove(OWNER, entry, KEY1, 2)).toEqual({ ok: false, error: "conflict", version: 3 });
    expect(logRows(OWNER)).toBe(rows);
    expect(remove(OWNER, entry, KEY1, 3)).toEqual({ ok: true, version: 4 });
    expect(logRows(OWNER)).toBe(rows - 1);
    expect(count(`home_system_changes WHERE homeowner_user_id='${OWNER}' AND property_key=${lit(KEY1)} AND change_kind='removed'`)).toBe(1);
  });

  it("rejects invalid input and an account without a usable address", () => {
    expect(save(OWNER, OWNER, KEY1, "roof", 4, { action: "deleted" })).toEqual({ ok: false, error: "invalid" });
    expect(save(OWNER, OWNER, KEY1, "", 0)).toEqual({ ok: false, error: "invalid" });
    expect(save(NO_HOME, NO_HOME, "", "roof", 0)).toEqual({ ok: false, error: "no_home" });
    expect(savePlan(NO_HOME, "", "h")).toEqual({ ok: false, error: "no_home" });
    expect(logRows(NO_HOME)).toBe(0);
  });
});

describe("earlier, unassigned history", () => {
  it("is kept, stays unassigned and is left out of property reads", () => {
    const read = agentRead(AGENT, ORG, CLIENT_LEGACY);
    expect(read.allowed).toBe(true);
    expect(read.property_key).toBe(KEY1);
    expect(read.entries).toEqual([]);
    expect(read.versions).toEqual({});
    expect(read.history).toEqual([]);
    // The existing account-level read still returns it, unchanged.
    const old = as(AGENT, `SELECT get_home_systems_for_agent('${ORG}', '${CLIENT_LEGACY}')`);
    expect(old.entries.length).toBe(3);
  });

  it("cannot be removed or reused through the property functions", () => {
    expect(remove(LEGACY, legacyRoofId, KEY1, 0)).toEqual({ ok: false, error: "wrong_property" });
    // A new answer for the same system starts fresh; the unassigned one is not treated as this home's.
    expect(save(LEGACY, LEGACY, KEY1, "roof", 0)).toEqual({ ok: true, version: 1, kind: "added" });
    expect(logRows(LEGACY, "property_key IS NULL")).toBe(3);
    expect(legacyDataHash()).not.toBe(""); // rows still present
    expect(count(`home_component_service_log WHERE id='${legacyRoofId}' AND property_key IS NULL`)).toBe(1);
  });

  it("existing functions keep working for accounts not yet switched over", () => {
    expect(legacySave(LEGACY, "roof", 2, "serviced")).toEqual({ ok: true, version: 3, kind: "updated" });
    expect(logRows(LEGACY, "property_key IS NULL")).toBe(4);
    expect(propVersion(LEGACY, KEY1, "roof")).toBe("1");
    expect(as(LEGACY, `SELECT delete_home_system_entry('${legacyRoofId}', 3)`).ok).toBe(true);
  });
});

describe("unauthorized access", () => {
  const calls = [
    saveQ(OWNER, KEY1, "roof", 0),
    `SELECT delete_home_system_entry_for_property('${U(999)}', ${lit(KEY1)}, 0)`,
    `SELECT get_home_systems_for_agent_property('${ORG}', '${CLIENT}')`,
    `SELECT save_home_property_plan(${lit(KEY1)}, 'h', '{}'::jsonb, NULL)`,
    `SELECT set_home_property_plan_state(${lit(KEY1)}, 'roof', 'done')`,
  ];

  it("signed-out visitors cannot run any of the new functions", () => {
    for (const q of calls) expect(fails(`SET ROLE anon; ${q}`)).toMatch(/permission denied for function/);
  });

  it("nobody but the database owner can run the internal helpers", () => {
    for (const role of ["anon", "authenticated"]) {
      expect(fails(`SET ROLE ${role}; SELECT home_locked_property_key('${OWNER}')`)).toMatch(/permission denied for function/);
      expect(fails(`SET ROLE ${role}; SELECT home_property_key('1 A St','x','GA','1')`)).toMatch(/permission denied for function/);
    }
  });

  it("a signed-in session without a user is refused", () => {
    expect(JSON.parse(sql(`SET ROLE authenticated; ${calls[0]}`))).toEqual({ ok: false, error: "unauthorized" });
    expect(JSON.parse(sql(`SET ROLE authenticated; ${calls[3]}`))).toEqual({ ok: false, error: "unauthorized" });
    expect(JSON.parse(sql(`SET ROLE authenticated; ${calls[4]}`))).toEqual({ ok: false, error: "unauthorized" });
  });

  it("another homeowner cannot save to, remove from or read this home", () => {
    const rows = logRows(OWNER);
    expect(save(OTHER, OWNER, KEY1, "hvac", 0)).toEqual({ ok: false, error: "forbidden" });
    const entry = sql(`SELECT id FROM home_component_service_log WHERE user_id='${OWNER}' AND property_key=${lit(KEY1)} LIMIT 1`);
    expect(remove(OTHER, entry, KEY1, 0)).toEqual({ ok: false, error: "forbidden" });
    expect(logRows(OWNER)).toBe(rows);
    // Same address, different owner: the key alone never opens another account's rows.
    expect(Number(sql(signedIn(OTHER, `SELECT count(*) FROM home_system_property_versions`)))).toBe(0);
    expect(Number(sql(signedIn(OTHER, `SELECT count(*) FROM home_component_service_log`)))).toBe(0);
    expect(Number(sql(signedIn(OTHER, `SELECT count(*) FROM home_system_changes`)))).toBe(0);
    expect(Number(sql(signedIn(OWNER, `SELECT count(*) FROM home_system_property_versions`)))).toBeGreaterThan(0);
  });

  it("owners cannot write the new stores or re-key history directly", () => {
    expect(fails(signedIn(OWNER, `INSERT INTO home_system_property_versions(homeowner_user_id, property_key, component_key, version) VALUES ('${OWNER}', ${lit(KEY2)}, 'roof', 9)`))).toMatch(/permission denied/);
    expect(fails(signedIn(OWNER, `UPDATE home_system_property_versions SET version = 0`))).toMatch(/permission denied/);
    expect(fails(signedIn(OWNER, `DELETE FROM home_system_property_versions`))).toMatch(/permission denied/);
    expect(fails(signedIn(OWNER, `INSERT INTO home_property_plans(user_id, property_key, source_hash, plan) VALUES ('${OWNER}', ${lit(KEY2)}, 'h', '{}')`))).toMatch(/permission denied/);
    expect(fails(signedIn(OWNER, `INSERT INTO home_property_plan_state(user_id, property_key, item_key, state) VALUES ('${OWNER}', ${lit(KEY2)}, 'roof', 'done')`))).toMatch(/permission denied/);
    for (const role of ["anon"]) {
      expect(fails(`SET ROLE ${role}; SELECT count(*) FROM home_property_plans`)).toMatch(/permission denied/);
    }
    // History rows: the earlier owner-read-only policy still blocks direct changes.
    sql(signedIn(OWNER, `UPDATE home_component_service_log SET property_key = ${lit(KEY2)}`));
    sql(signedIn(OWNER, `UPDATE home_system_changes SET property_key = ${lit(KEY2)}`));
    expect(logRows(OWNER, `property_key=${lit(KEY2)}`)).toBe(1);
    expect(fails(signedIn(OWNER, `INSERT INTO home_component_service_log(user_id, component_key, property_key) VALUES ('${OWNER}', 'roof', ${lit(KEY2)})`))).toMatch(/row-level security/);
  });
});

describe("professional access is unchanged", () => {
  it("an agent with the homeowner's permission works only on the current home", () => {
    const v = Number(propVersion(OWNER, KEY1, "roof"));
    expect(save(AGENT, OWNER, KEY2, "roof", 1, { org: ORG, action: "serviced" })).toEqual({ ok: false, error: "stale_property" });
    expect(save(AGENT, OWNER, KEY1, "roof", v, { org: ORG, action: "confirmed" })).toEqual({ ok: false, error: "invalid" });
    expect(save(AGENT, OWNER, KEY1, "roof", v, { org: ORG, action: "serviced" })).toEqual({ ok: true, version: v + 1, kind: "updated" });
    expect(count(`home_component_service_log WHERE user_id='${OWNER}' AND entered_by_role='agent' AND entered_by_org_id='${ORG}' AND property_key=${lit(KEY1)}`)).toBe(1);
    const read = agentRead(AGENT, ORG, CLIENT);
    expect(read.allowed).toBe(true);
    expect(read.property_key).toBe(KEY1);
    expect(read.entries.length).toBe(logRows(OWNER, `property_key=${lit(KEY1)}`));
    expect(read.versions).toEqual({ roof: v + 1 });
    expect(JSON.stringify(read)).not.toContain("2024"); // the other home's roof year
    expect(read.entries.every((e: Record<string, unknown>) => !("property_key" in e) && !("user_id" in e))).toBe(true);
  });

  it("an agent cannot remove entries, and outsiders get nothing", () => {
    const entry = sql(`SELECT id FROM home_component_service_log WHERE user_id='${OWNER}' AND property_key=${lit(KEY1)} LIMIT 1`);
    expect(remove(AGENT, entry, KEY1, 0).ok).toBe(false);
    expect(save(OUTSIDE_AGENT, OWNER, KEY1, "roof", 0, { org: ORG2, action: "serviced" })).toEqual({ ok: false, error: "forbidden" });
    expect(save(OUTSIDE_AGENT, OWNER, KEY1, "roof", 0, { org: ORG, action: "serviced" })).toEqual({ ok: false, error: "forbidden" });
    expect(agentRead(OUTSIDE_AGENT, ORG, CLIENT)).toEqual({ allowed: false, reason: "not_member" });
    expect(agentRead(OUTSIDE_AGENT, ORG2, CLIENT)).toEqual({ allowed: false, reason: "no_account" });
  });

  it("stops as soon as the homeowner withdraws permission or the connection", () => {
    const v = Number(propVersion(OWNER, KEY1, "roof"));
    sql(`UPDATE home_system_access_grants SET revoked_at = now() WHERE homeowner_user_id='${OWNER}'`);
    expect(save(AGENT, OWNER, KEY1, "roof", v, { org: ORG, action: "serviced" })).toEqual({ ok: false, error: "forbidden" });
    expect(agentRead(AGENT, ORG, CLIENT)).toEqual({ allowed: false, reason: "no_permission" });
    sql(`UPDATE home_system_access_grants SET revoked_at = NULL WHERE homeowner_user_id='${OWNER}';
         UPDATE homeowner_lender_consents SET revoked_at = now() WHERE homeowner_id='${OWNER}'`);
    expect(save(AGENT, OWNER, KEY1, "roof", v, { org: ORG, action: "serviced" })).toEqual({ ok: false, error: "forbidden" });
    expect(agentRead(AGENT, ORG, CLIENT)).toEqual({ allowed: false, reason: "no_permission" });
    expect(propVersion(OWNER, KEY1, "roof")).toBe(String(v));
  });
});

describe("plans", () => {
  it("keeps one plan and one set of item states per home", () => {
    expect(savePlan(PLANNER, KEY1, "h1", '{"items":[{"key":"roof"}],"selectedKeys":["roof"]}')).toEqual({ ok: true });
    expect(setState(PLANNER, KEY1, "roof", "done")).toEqual({ ok: true });
    moveTo(PLANNER, HOME2);
    expect(savePlan(PLANNER, KEY1, "h1b")).toEqual({ ok: false, error: "stale_property" });
    expect(setState(PLANNER, KEY1, "roof", "dismissed")).toEqual({ ok: false, error: "stale_property" });
    expect(savePlan(PLANNER, KEY2, "h2")).toEqual({ ok: true });
    expect(savePlan(PLANNER, KEY2, "h2b")).toEqual({ ok: true });
    expect(setState(PLANNER, KEY2, "hvac", "dismissed")).toEqual({ ok: true });
    expect(sql(`SELECT string_agg(property_key || '=' || source_hash, ';' ORDER BY source_hash) FROM home_property_plans WHERE user_id='${PLANNER}'`))
      .toBe(`${KEY1}=h1;${KEY2}=h2b`);
    expect(sql(`SELECT string_agg(property_key || '=' || item_key || ':' || state, ';' ORDER BY item_key) FROM home_property_plan_state WHERE user_id='${PLANNER}'`))
      .toBe(`${KEY2}=hvac:dismissed;${KEY1}=roof:done`);
    expect(setState(PLANNER, KEY2, "hvac", null)).toEqual({ ok: true });
    expect(count(`home_property_plan_state WHERE user_id='${PLANNER}'`)).toBe(1);
    expect(count(`home_plans WHERE user_id='${PLANNER}'`) + count(`home_plan_state WHERE user_id='${PLANNER}'`)).toBe(0);
  });

  it("is private to its owner and validates input", () => {
    expect(Number(sql(signedIn(OTHER, `SELECT count(*) FROM home_property_plans`)))).toBe(0);
    expect(Number(sql(signedIn(OTHER, `SELECT count(*) FROM home_property_plan_state`)))).toBe(0);
    expect(Number(sql(signedIn(PLANNER, `SELECT count(*) FROM home_property_plans`)))).toBe(2);
    expect(savePlan(PLANNER, KEY2, "", "{}")).toEqual({ ok: false, error: "invalid" });
    expect(savePlan(PLANNER, KEY2, "h", "[]")).toEqual({ ok: false, error: "invalid" });
    expect(setState(PLANNER, KEY2, "roof", "finished")).toEqual({ ok: false, error: "invalid" });
    expect(setState(PLANNER, KEY2, "", "done")).toEqual({ ok: false, error: "invalid" });
  });

  it("leaves the earlier account-level plan untouched and usable", () => {
    expect(count(`home_plans WHERE user_id='${LEGACY}' AND source_hash='old'`)).toBe(1);
    expect(count(`home_plan_state WHERE user_id='${LEGACY}' AND item_key='roof' AND state='done'`)).toBe(1);
    sql(signedIn(LEGACY, `UPDATE home_plans SET source_hash='old2' WHERE user_id='${LEGACY}'`));
    expect(count(`home_plans WHERE user_id='${LEGACY}' AND source_hash='old2'`)).toBe(1);
  });
});

describe("activation rules are unchanged", () => {
  const invite = () => sql(`SELECT coalesce(activated_at::text, '') FROM homeowner_claim_invites WHERE claimed_by='${CLAIMER}'`);
  const gift = () => sql(`SELECT coalesce(activated_at::text, '') FROM invitation_claim_invites WHERE claimed_by='${GIFTED}'`);

  it("only the homeowner's own completed maintenance activates an individual invitation", () => {
    sql(`INSERT INTO homeowner_claim_invites(client_id, org_id, created_by, email, nonce, expires_at, claimed_at, claimed_by, home_confirmed_at)
         VALUES ('${CLIENT_CLAIM}','${ORG}','${AGENT}','claimer@example.invalid','n1',now()+interval '14 days',now(),'${CLAIMER}',now())`);
    expect(save(CLAIMER, CLAIMER, KEY1, "roof", 0, { action: "confirmed" }).ok).toBe(true);
    expect(invite()).toBe("");
    expect(save(AGENT, CLAIMER, KEY1, "hvac", 0, { org: ORG, action: "serviced" }).ok).toBe(true);
    expect(invite()).toBe("");
    expect(save(CLAIMER, CLAIMER, KEY1, "roof", 1, { action: "serviced", on: "2999-01-01" }).ok).toBe(true);
    expect(invite()).toBe("");
    // A refused save (wrong home) creates no entry, so it cannot activate either.
    expect(save(CLAIMER, CLAIMER, KEY2, "roof", 2, { action: "serviced" })).toEqual({ ok: false, error: "stale_property" });
    expect(invite()).toBe("");
    expect(save(CLAIMER, CLAIMER, KEY1, "roof", 2, { action: "serviced" }).ok).toBe(true);
    const first = invite();
    expect(first).not.toBe("");
    expect(save(CLAIMER, CLAIMER, KEY1, "roof", 3, { action: "replaced" }).ok).toBe(true);
    expect(invite()).toBe(first);
  });

  it("a campaign invitation activates once, on completed maintenance only", () => {
    sql(`INSERT INTO invitation_firms(id, name) VALUES ('${FIRM}','Fictional Title Office');
         INSERT INTO invitation_campaigns(id, firm_id, name, household_capacity) VALUES ('${CAMP}','${FIRM}','Isolation test',5);`);
    const row = { import_key: "k-gift", name: "Person Gift", email: "gift@example.invalid", address_line1: "12 Oak St", zip: "30076", address_key: "12 oak st|30076" };
    sql(`SELECT reserve_invitation_households('${CAMP}','firm',NULL,'${JSON.stringify([row])}'::jsonb)`);
    const household = sql(`SELECT id FROM invitation_households WHERE campaign_id='${CAMP}'`);
    sql(`INSERT INTO invitation_claim_invites(org_id, created_by, email, nonce, expires_at, campaign_id, household_id, claimed_at, claimed_by, home_confirmed_at)
         VALUES ('${FIRM}','${ADMIN}','gift@example.invalid','n2',now()+interval '14 days','${CAMP}','${household}',now(),'${GIFTED}',now())`);
    expect(save(GIFTED, GIFTED, KEY1, "roof", 0, { action: "confirmed" }).ok).toBe(true);
    expect(gift()).toBe("");
    expect(save(GIFTED, GIFTED, KEY1, "roof", 1, { action: "serviced" }).ok).toBe(true);
    const first = gift();
    expect(first).not.toBe("");
    expect(count(`invitation_households WHERE id='${household}' AND activated_at IS NOT NULL`)).toBe(1);
    expect(save(GIFTED, GIFTED, KEY1, "hvac", 0, { action: "replaced" }).ok).toBe(true);
    expect(gift()).toBe(first);
  });
});

describe("transactions", () => {
  it("an address change in flight cannot let a save land on the wrong home", async () => {
    expect(save(MOVER, MOVER, KEY1, "roof", 0).ok).toBe(true);
    const started = Date.now();
    const move = run("psql", [...args, "-c", `BEGIN; UPDATE profiles SET address='900 Pine Ave', city='Alpharetta', zip='30009' WHERE id='${MOVER}'; SELECT pg_sleep(1.5); COMMIT;`]);
    await new Promise((r) => setTimeout(r, 400));
    // Sent from a screen that still shows the first home: waits for the change, then is refused.
    const late = await run("psql", [...args, "-c", signedIn(MOVER, saveQ(MOVER, KEY1, "roof", 1, { action: "serviced" }))]);
    await move;
    expect(JSON.parse(late.stdout.trim())).toEqual({ ok: false, error: "stale_property" });
    expect(Date.now() - started).toBeGreaterThan(1200);
    expect(logRows(MOVER)).toBe(1);
    expect(propVersion(MOVER, KEY1, "roof")).toBe("1");
    expect(save(MOVER, MOVER, KEY2, "roof", 0).ok).toBe(true);
  });

  it("a failure part-way through leaves no entry, counter or history behind", () => {
    sql(`CREATE FUNCTION pg_temp_fail() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN
           IF NEW.homeowner_user_id = '${ROLLBACK}' THEN RAISE EXCEPTION 'simulated history failure'; END IF; RETURN NEW; END $f$;
         CREATE TRIGGER simulated_failure BEFORE INSERT ON home_system_changes FOR EACH ROW EXECUTE FUNCTION pg_temp_fail();`);
    expect(fails(signedIn(ROLLBACK, saveQ(ROLLBACK, KEY1, "roof", 0)))).toMatch(/simulated history failure/);
    sql(`DROP TRIGGER simulated_failure ON home_system_changes; DROP FUNCTION pg_temp_fail();`);
    expect(logRows(ROLLBACK)).toBe(0);
    expect(count(`home_system_property_versions WHERE homeowner_user_id='${ROLLBACK}'`)).toBe(0);
    expect(save(ROLLBACK, ROLLBACK, KEY1, "roof", 0)).toEqual({ ok: true, version: 1, kind: "added" });
  });
});

describe("access-control catalog", () => {
  it("functions and tables carry exactly the intended privileges", () => {
    const fns = sql(`SELECT string_agg(p.proname || ':' || (CASE WHEN p.prosecdef THEN 'definer' ELSE 'invoker' END) || ':' || coalesce(array_to_string(p.proconfig, ','), '')
        || ':anon=' || has_function_privilege('anon', p.oid, 'EXECUTE') || ':auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')
        || ':public=' || (EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)), E'\\n' ORDER BY p.proname)
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN
      ('home_property_key','home_locked_property_key','save_home_system_for_property','delete_home_system_entry_for_property',
       'get_home_systems_for_agent_property','save_home_property_plan','set_home_property_plan_state')`);
    const sp = "search_path=public, pg_temp";
    expect(fns.split("\n")).toEqual([
      `delete_home_system_entry_for_property:definer:${sp}:anon=false:auth=true:public=false`,
      `get_home_systems_for_agent_property:definer:${sp}:anon=false:auth=true:public=false`,
      `home_locked_property_key:definer:${sp}:anon=false:auth=false:public=false`,
      `home_property_key:invoker:${sp}:anon=false:auth=false:public=false`,
      `save_home_property_plan:definer:${sp}:anon=false:auth=true:public=false`,
      `save_home_system_for_property:definer:${sp}:anon=false:auth=true:public=false`,
      `set_home_property_plan_state:definer:${sp}:anon=false:auth=true:public=false`,
    ]);
    const tables = sql(`SELECT string_agg(c.relname || ':rls=' || c.relrowsecurity
        || ':anon=' || coalesce((SELECT string_agg(privilege_type, ',' ORDER BY privilege_type) FROM information_schema.role_table_grants g WHERE g.table_schema='public' AND g.table_name=c.relname AND g.grantee='anon'), '')
        || ':auth=' || coalesce((SELECT string_agg(privilege_type, ',' ORDER BY privilege_type) FROM information_schema.role_table_grants g WHERE g.table_schema='public' AND g.table_name=c.relname AND g.grantee='authenticated'), ''), E'\\n' ORDER BY c.relname)
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('home_system_property_versions','home_property_plans','home_property_plan_state')`);
    expect(tables.split("\n")).toEqual([
      "home_property_plan_state:rls=true:anon=:auth=SELECT",
      "home_property_plans:rls=true:anon=:auth=SELECT",
      "home_system_property_versions:rls=true:anon=:auth=SELECT",
    ]);
  });
});
