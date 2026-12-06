import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mapUploadRows, parseCsvTable, runUploadBatches, suggestMapping, toBatches, uploadCounts } from "../invitation-upload";
import { SAMPLE_CSV } from "./invitation-upload.test";

// Disposable loopback-only PostgreSQL (docs/release-candidates/run-focused-worker-tests.sh).
// Own throwaway database; never a hosted database. All people and firms are fictional.
const optedOut = new Set<string>();
vi.mock("../suppression.server", () => ({ isSuppressed: async (_a: unknown, i: { email?: string }) => optedOut.has(i.email ?? "") }));
vi.mock("../campaigns-run.server", () => ({ MONTHLY_CAP: 2 }));

const base = ["-h", "/tmp/worker-local-pg/socket", "-p", "55439", "-U", "local_worker", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"];
const sql = (q: string) => execFileSync("psql", [...base, "-d", "invup", "-c", q], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const count = (q: string) => Number(sql(`SELECT count(*) FROM ${q}`));
const U = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const LENDER_OFFICE = U(1), TITLE_OFFICE = U(2), CAMP_LENDER = U(10), CAMP_TITLE = U(11), BOOK_ORG = U(20);

/** The same calls the server code makes, answered by the local database. */
const admin = {
  rpc: async (fn: string, a: Record<string, unknown>) => {
    try {
      return { data: JSON.parse(sql(`SELECT ${fn}('${a["_campaign_id"]}','${a["_source_type"]}',NULL,'${JSON.stringify(a["_rows"]).replace(/'/g, "''")}'::jsonb)`)), error: null };
    } catch (e: any) { return { data: null, error: { message: String(e.stderr ?? e.message) } }; }
  },
  from: (table: string) => {
    const eq: Record<string, string> = {};
    const q: any = {
      select: () => q, eq: (k: string, v: string) => { eq[k] = v; return q; }, filter: () => q,
      maybeSingle: async () => {
        const out = sql(`SELECT row_to_json(t) FROM (SELECT language FROM ${table} WHERE id='${eq["id"]}') t`);
        return { data: out ? JSON.parse(out) : null, error: null };
      },
      then: (ok: (v: unknown) => unknown) => {
        const out = sql(`SELECT COALESCE(json_agg(t),'[]') FROM (SELECT import_key,status,reason FROM ${table} WHERE campaign_id='${eq["campaign_id"]}' AND source_type='${eq["source_type"]}') t`);
        return Promise.resolve({ data: JSON.parse(out), error: null }).then(ok);
      },
    };
    return q;
  },
};

const fileRows = () => { const t = parseCsvTable(SAMPLE_CSV); return mapUploadRows(t.rows, suggestMapping(t.headers)); };
const upload = async (camp: string, size = 50, failAfterSaving = -1) => {
  const { importFirmUploadBatch } = await import("../invitation-campaign.server");
  const batches = toBatches(fileRows(), size);
  let fail = failAfterSaving;
  const send = async (rows: ReturnType<typeof fileRows>, i: number) => {
    const out = await importFirmUploadBatch(admin, camp, rows);
    if (i === fail) { fail = -1; throw new Error("Connection lost."); }   // saved, but the answer never arrived
    return out.results;
  };
  return { batches, send, first: await runUploadBatches(batches, send) };
};

beforeAll(() => {
  execFileSync("psql", [...base, "-d", "postgres", "-c", "DROP DATABASE IF EXISTS invup"], { stdio: "pipe" });
  execFileSync("psql", [...base, "-d", "postgres", "-c", "CREATE DATABASE invup"], { stdio: "pipe" });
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
  optedOut.clear();
  sql(`TRUNCATE invitation_sends, invitation_claim_invites, invitation_recipients, invitation_households, invitation_campaigns, invitation_firms, lender_portfolio_clients, lender_portfolios, lender_orgs, property_enrichment_queue CASCADE;
    INSERT INTO invitation_firms(id,name) VALUES ('${LENDER_OFFICE}','Fictional Lending Office'),('${TITLE_OFFICE}','Fictional Title & Closing');
    INSERT INTO invitation_campaigns(id,firm_id,name,household_capacity,language) VALUES ('${CAMP_LENDER}','${LENDER_OFFICE}','Lender office test',10,'es'),('${CAMP_TITLE}','${TITLE_OFFICE}','Title office test',10,'recipient');
    INSERT INTO lender_orgs VALUES ('${BOOK_ORG}','lender',5);`);
});

describe("homeowner list upload into a campaign (local PostgreSQL)", () => {
  it("the preview steps create nothing", () => {
    expect(fileRows()).toHaveLength(4);
    expect(count("invitation_recipients")).toBe(0);
    expect(count("invitation_households")).toBe(0);
  });

  it("imports the sample: two reserved, the repeated row a duplicate, the row without an email kept as incomplete", async () => {
    const { first } = await upload(CAMP_LENDER);
    expect(first.error).toBeNull();
    const rows = first.done.flat();
    expect(rows.map((r) => [r.status, r.reason, r.already])).toEqual([
      ["eligible", null, false], ["eligible", null, false], ["eligible", null, true], ["invalid", "missing_email", false],
    ]);
    expect(uploadCounts(rows)).toEqual({ eligible: 2, duplicate: 1, invalid: 1 });
    expect(count(`invitation_households WHERE campaign_id='${CAMP_LENDER}'`)).toBe(2);
    expect(sql(`SELECT address_line1 FROM invitation_recipients WHERE email='ana@example.invalid'`)).toBe("12 Peach Lane, Unit 4");
  });

  it("no language column: every row takes the selected campaign's language", async () => {
    await upload(CAMP_LENDER);
    await upload(CAMP_TITLE);
    expect(sql(`SELECT string_agg(DISTINCT language, ',') FROM invitation_recipients WHERE campaign_id='${CAMP_LENDER}'`)).toBe("es");
    expect(sql(`SELECT string_agg(DISTINCT language, ',') FROM invitation_recipients WHERE campaign_id='${CAMP_TITLE}'`)).toBe("en");
  });

  it("importing the same file again adds no reservations and no rows", async () => {
    await upload(CAMP_LENDER);
    const before = [count("invitation_households"), count("invitation_recipients")];
    const { first } = await upload(CAMP_LENDER);
    expect(first.done.flat().every((r) => r.already)).toBe(true);
    expect(uploadCounts(first.done.flat())).toEqual({ duplicate: 4 });
    expect([count("invitation_households"), count("invitation_recipients")]).toEqual(before);
  });

  it("a batch that was saved but reported as failed can be retried without duplicating reservations", async () => {
    const { batches, send, first } = await upload(CAMP_LENDER, 2, 0);
    expect(first).toMatchObject({ done: [], error: "Connection lost." });
    expect(count("invitation_households")).toBe(2);
    const retried = await runUploadBatches(batches, send, first);
    expect(retried.error).toBeNull();
    expect(retried.done.flat()).toHaveLength(4);
    expect(count("invitation_households")).toBe(2);
    expect(count("invitation_recipients")).toBe(3);
    expect(retried.done.flat().map((r) => r.status)).toEqual(["eligible", "eligible", "eligible", "invalid"]);
  });

  it("a failure in a later batch keeps the earlier batch's results", async () => {
    const { batches, send, first } = await upload(CAMP_LENDER, 2, 1);
    expect(first.done).toHaveLength(1);
    const retried = await runUploadBatches(batches, send, first);
    expect(retried.done[0]).toEqual(first.done[0]);
    expect(count("invitation_households")).toBe(2);
  });

  it("each office's upload stays in its own campaign and touches no client book or lookup queue", async () => {
    await upload(CAMP_LENDER);
    await upload(CAMP_TITLE);
    expect(count(`invitation_households WHERE campaign_id='${CAMP_LENDER}'`)).toBe(2);
    expect(count(`invitation_households WHERE campaign_id='${CAMP_TITLE}'`)).toBe(2);
    expect(count("lender_portfolio_clients")).toBe(0);
    expect(count("property_enrichment_queue")).toBe(0);
    expect(sql(`SELECT profile_allowance FROM lender_orgs WHERE id='${BOOK_ORG}'`)).toBe("5");
    expect(count("invitation_sends")).toBe(0);
  });

  it("opt-outs and a full campaign keep their existing outcomes", async () => {
    optedOut.add("ben@example.invalid");
    sql(`UPDATE invitation_campaigns SET household_capacity=0 WHERE id='${CAMP_TITLE}'`);
    expect(uploadCounts((await upload(CAMP_LENDER)).first.done.flat())).toEqual({ eligible: 1, suppressed: 1, duplicate: 1, invalid: 1 });
    expect(uploadCounts((await upload(CAMP_TITLE)).first.done.flat())).toEqual({ waiting_capacity: 1, suppressed: 1, duplicate: 1, invalid: 1 });
  });
});
