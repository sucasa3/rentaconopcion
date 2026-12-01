import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { approveReverseUpload, reverseUploadSummary, confirmReverseUploadProperty, dismissReverseUploadProperty } from "../upload-reverse.server";
import { approveMixedUploadSpend, getMixedUploadSummary } from "../mixed-upload.server";
import { updateStagedContact } from "../staged-contacts.server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const differentPerson = JSON.parse(readFileSync("src/lib/__tests__/fixtures/reverse-different-person.json", "utf8"));

// Production server orchestration + real review RPCs against a disposable local DB.
// Every provider request is an injected in-process fixture; global fetch throws.
const args = ["-h", "/tmp/worker-local-pg/socket", "-p", "55439", "-U", "local_worker", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"];
const sql = (q: string, db = "reverse_flow") => execFileSync("psql", [...args, "-d", db, "-c", q], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const literal = (v: unknown): string => v === null || v === undefined ? "NULL" : typeof v === "number" || typeof v === "boolean" ? String(v) : `'${(typeof v === "string" ? v : JSON.stringify(v)).replace(/'/g, "''")}'`;
const U = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12,"0")}`;

/** Minimal Data API adapter for tests only. It runs SQL only on the explicit local socket. */
class LocalQuery {
  filters: string[] = []; selection = "*"; op = "select"; values: any; singleRow = false; orderBy = ""; maxRows = "";
  constructor(public table: string) {}
  select(fields = "*") { this.selection = fields; return this; }
  eq(k: string,v: unknown) { this.filters.push(`${k}=${literal(v)}`); return this; }
  is(k: string,v: unknown) { this.filters.push(`${k} IS ${literal(v)}`); return this; }
  in(k: string,vs: unknown[]) { this.filters.push(`${k} IN (${vs.map(literal).join(",")})`); return this; }
  or(s: string) { this.filters.push(`(${s.split(",").map((f) => { const [k,_op,...v]=f.split("."); return `${k}=${literal(v.join("."))}`; }).join(" OR ")})`); return this; }
  order(k: string) { this.orderBy = ` ORDER BY ${k}`; return this; }
  limit(n: number) { this.maxRows = ` LIMIT ${n}`; return this; }
  maybeSingle() { this.singleRow = true; return this; }
  single() { this.singleRow = true; return this; }
  update(v: any) { this.op = "update"; this.values = v; return this; }
  upsert(v: any[]) { this.op = "insert"; this.values = v; return this; }
  then(resolve: (v: any) => unknown) {
    try {
      const where = this.filters.length ? ` WHERE ${this.filters.join(" AND ")}` : "";
      let q = `SELECT ${this.selection} FROM ${this.table}${where}${this.orderBy}${this.maxRows}`;
      if (this.op === "update") q = `UPDATE ${this.table} SET ${Object.entries(this.values).map(([k,v]) => `${k}=${literal(v)}`).join(",")}${where} RETURNING ${this.selection}`;
      if (this.op === "insert") { const keys = Object.keys(this.values[0]); q = `INSERT INTO ${this.table}(${keys.join(",")}) VALUES ${this.values.map((v: any) => `(${keys.map((k) => literal(v[k])).join(",")})`).join(",")} ON CONFLICT DO NOTHING RETURNING *`; }
      const wrapper = this.op === "select" ? `SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]') FROM (${q}) t` : `WITH t AS (${q}) SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]') FROM t`;
      const data = JSON.parse(sql(wrapper));
      return Promise.resolve(resolve({ data: this.singleRow ? data[0] ?? null : data, error: null }));
    } catch (e) { return Promise.resolve(resolve({ data: null, error: { message: String(e) } })); }
  }
}
const admin = { from: (t: string) => new LocalQuery(t), rpc: async (name: string,p: Record<string,unknown>) => {
  try { return { data: JSON.parse(sql(`SELECT ${name}(${Object.entries(p).map(([k,v]) => `${k}=>${literal(v)}`).join(",")})`)), error: null }; }
  catch(e) { return { data: null, error: { message: String(e) } }; }
} };
function person(street: string, name = "Multi Owner") { return { name: { full: name }, propertyOwner: true,
  property: { address: { street, city: "Buford", state: "GA", zip: "30518", fullAddress: `${street}, Buford GA 30518` } },
  addresses: [{ fullAddress: "99 Mailing Rd" }] }; }
const fixture = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
  const body = JSON.parse(String(init?.body));
  const phone = body.requests[0].phone;
  let persons: unknown[] = [];
  if (phone.endsWith("0001")) persons = [person("12 Oak St", "Matched Owner")];
  if (phone.endsWith("0003")) persons = [person("40 Pine Rd"),person("70 Elm Ln")];
  if (phone.endsWith("0007")) persons = [person("88 Birch Way", "Matched Owner")];
  if (phone.endsWith("0042")) persons = differentPerson.rawPersons;
  return new Response(JSON.stringify({ result: { data: [{ persons }] } }), { status: 200 });
});
beforeAll(() => {
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("External calls forbidden in $0 mock test"); }));
  sql("DROP DATABASE IF EXISTS reverse_flow","postgres"); sql("CREATE DATABASE reverse_flow","postgres");
  const source = readFileSync("src/lib/__tests__/mixed-upload-sql.test.ts","utf8");
  const fixtureSql = source.split("const FIXTURE = `")[1]?.split("`;\n")[0];
  if (!fixtureSql) throw new Error("Local fixture missing");
  sql(fixtureSql);
  sql(readFileSync("docs/release-candidates/mixed-upload-migration.sql","utf8"));
  sql(`CREATE TABLE lender_members(user_id uuid,lender_org_id uuid);
    CREATE TABLE property_intel(address_line1 text,zip text,avm jsonb,detail jsonb);
    CREATE TABLE batchdata_reverse_lookups(id uuid DEFAULT gen_random_uuid(),org_id uuid,requested_by uuid,input_phone text,input_email text,status text,estimated_cost_cents int,created_at timestamptz DEFAULT now());
    CREATE TABLE deletion_suppressions(email_hmac text,phone_hmac text,address_hmac text,scope text DEFAULT 'all');`);
  sql(readFileSync("docs/release-candidates/upload-reverse-migration.sql","utf8"));
  sql(readFileSync("drizzle/migrations/0051_upload_reverse_all_persons_rerun.sql","utf8"));
  sql(readFileSync("docs/release-candidates/reverse-identity-guard.sql","utf8"));
  sql(readFileSync("docs/release-candidates/contact-correction.sql","utf8"));
});

for (const [role, offset] of [["agent",100],["lender",200]] as const) {
  describe(`${role}: complete retained-contact $0 mock flow`, () => {
    const actor = U(offset), book = U(offset+1), org = U(offset+2), batch = U(offset+3);
    const ids = [U(offset+4),U(offset+5),U(offset+6)];
    const approve = () => approveReverseUpload({ admin, actor, batchId: batch, selectedIds: ids, maxLookups: 3, maxCostCents: 90, apiKey: "local-fixture-not-a-credential", monthCap: 1000, fetcher: fixture });
    it("retains 3 contacts without homes, capacity spend or searches", async () => {
      sql(`INSERT INTO lender_orgs(id,org_type,profile_allowance) VALUES('${org}','${role}',2);
        INSERT INTO lender_portfolios VALUES('${book}','${org}','${actor}'); INSERT INTO lender_members VALUES('${actor}','${org}');
        INSERT INTO contact_import_batches(id,book_id,created_by,upload_flow,total_rows,counts) VALUES('${batch}','${book}','${actor}','mixed',3,'{"contact_only":3}');`);
      for (let i=0;i<3;i++) sql(`INSERT INTO upload_staged_rows(id,batch_id,book_id,row_number,outcome,payload) VALUES('${ids[i]}','${batch}','${book}',${i+1},'contact_only',${literal({ name: ["Matched Owner","No Match","Multi Owner"][i],phone:`678${offset+200}000${i+1}`, email:i===2 ? `multi${role}@example.com`:null })})`);
      expect((await reverseUploadSummary(admin,actor,batch)).contacts.filter((c) => c.eligible)).toHaveLength(3);
      expect(sql(`SELECT count(*) FROM lender_portfolio_clients WHERE portfolio_id='${book}'`)).toBe("0");
      expect(sql(`SELECT count(*) FROM upload_reverse_searches WHERE batch_id='${batch}'`)).toBe("0");
    });
    it("approval reserves 90 cents, mock returns matched/no-match/multiple properties held for review", async () => {
      const r = await approve(); expect(r).toEqual({ sent:3,maxCostCents:90 });
      const summary = await reverseUploadSummary(admin,actor,batch);
      expect(summary.contacts.map((c) => c.searches.at(-1)?.status)).toEqual(["matched","no_match","needs_review"]);
      expect(summary.contacts[2].searches.at(-1)?.properties).toHaveLength(2);
      expect(summary.contacts[2].searches.at(-1)?.properties.every((p: any) => p.status==="needs_review")).toBe(true);
      expect(summary.contacts[1].searches.at(-1)?.estimatedCents).toBe(0);
      expect(sql(`SELECT count(*) FROM lender_portfolio_clients WHERE portfolio_id='${book}'`)).toBe("0");
      expect(sql(`SELECT count(*) FROM enrichment_release_grants WHERE portfolio_id='${book}'`)).toBe("0");
    });
    it("repeated approval dispatches no additional mock searches", async () => {
      const before = fixture.mock.calls.length;
      expect(await approve()).toEqual({ sent:0,maxCostCents:0 });
      expect(fixture.mock.calls.length).toBe(before);
    });
    it("confirmed property waits with zero agent capacity; lender adds with hold", async () => {
      const summary = await reverseUploadSummary(admin,actor,batch);
      const property = summary.contacts[0].searches.at(-1)?.properties[0];
      expect(property).toBeDefined(); if (!property) throw new Error("Missing property");
      const r = await confirmReverseUploadProperty(admin,actor,property.id);
      expect(r.status).toBe(role==="agent"?"waiting_capacity":"added");
      if(role==="agent") { sql(`INSERT INTO agent_credit_ledger VALUES('${org}',2)`); expect((await confirmReverseUploadProperty(admin,actor,property.id)).status).toBe("added"); }
      expect(sql(`SELECT count(*) FROM enrichment_intake_holds h JOIN lender_portfolio_clients c ON c.id=h.client_id WHERE c.portfolio_id='${book}' AND released_at IS NULL`)).toBe("1");
      expect(sql(`SELECT count(*) FROM property_enrichment_queue WHERE portfolio_id='${book}'`)).toBe("0");
    });
    it("confirms two properties separately: one saved home added, other waits for capacity", async () => {
      sql("INSERT INTO property_intel VALUES('40 Pine Rd','30518','{}',null)");
      const summary = await reverseUploadSummary(admin,actor,batch);
      const properties = summary.contacts[2].searches.at(-1)?.properties;
      expect(properties).toHaveLength(2); if(!properties) throw new Error("Missing properties");
      const pine = properties.find((p: any) => p.address.startsWith("40 Pine"));
      const elm = properties.find((p: any) => p.address.startsWith("70 Elm"));
      if(!pine || !elm) throw new Error("Missing distinct properties");
      expect(await confirmReverseUploadProperty(admin,actor,pine.id)).toEqual({ status:"added",cached:true });
      expect((await confirmReverseUploadProperty(admin,actor,elm.id)).status).toBe("waiting_capacity");
      expect((await confirmReverseUploadProperty(admin,actor,pine.id)).status).toBe("added");
      expect(sql(`SELECT count(*) FROM lender_portfolio_clients WHERE portfolio_id='${book}'`)).toBe("2");
      expect(sql(`SELECT total_rows FROM contact_import_batches WHERE id='${batch}'`)).toBe("3");
    });
    it("separate enrichment approval releases saved record free; paid home requires 10-cent approval", async () => {
      const saved = await approveMixedUploadSpend({ admin,batchId:batch,actorId:actor,maxLookups:0,maxCostCents:0 });
      expect(saved).toMatchObject({ paid_lookups:0,cached_reuse:1,max_cost_cents:0 });
      expect(sql(`SELECT max_dispatches FROM enrichment_release_grants WHERE id='${(saved as any).cached_grant_id}'`)).toBe("0");
      await expect(approveMixedUploadSpend({ admin,batchId:batch,actorId:actor,maxLookups:1,maxCostCents:9 })).rejects.toThrow();
      const paid = await approveMixedUploadSpend({ admin,batchId:batch,actorId:actor,maxLookups:1,maxCostCents:10 });
      expect(paid).toMatchObject({ paid_lookups:1,cached_reuse:0,max_cost_cents:10 });
      expect(sql(`SELECT cardinality(job_ids)||'|'||max_dispatches FROM enrichment_release_grants WHERE id='${paid.grant_id}'`)).toBe("1|1");
      expect(await approveMixedUploadSpend({ admin,batchId:batch,actorId:actor,maxLookups:1,maxCostCents:10 })).toMatchObject({ released:0 });
      // There is no worker in this fixture; release is demonstrated without any provider execution.
      expect(vi.mocked(fetch)).not.toHaveBeenCalled();
    });
  });
}
describe("a different person is returned for the contact information", () => {
  const actor = U(300), book = U(301), org = U(302), batch = U(303), same = U(304), other = U(305);
  const candidate = (stagedId: string) => sql(`SELECT p.id FROM upload_reverse_properties p JOIN upload_reverse_searches s ON s.id=p.search_id WHERE s.staged_id='${stagedId}'`);
  const clients = () => sql(`SELECT count(*) FROM lender_portfolio_clients WHERE portfolio_id='${book}'`);
  const holds = () => sql(`SELECT count(*) FROM enrichment_intake_holds WHERE batch_id='${batch}'`);
  it("shows the original contact, returned person, address and provider-reported ownership together; nothing is added", async () => {
    sql(`INSERT INTO lender_orgs(id,org_type,profile_allowance) VALUES('${org}','lender',5);
      INSERT INTO lender_portfolios VALUES('${book}','${org}','${actor}'); INSERT INTO lender_members VALUES('${actor}','${org}');
      INSERT INTO contact_import_batches(id,book_id,created_by,upload_flow,total_rows,counts) VALUES('${batch}','${book}','${actor}','mixed',2,'{"contact_only":2}');
      INSERT INTO upload_staged_rows(id,batch_id,book_id,row_number,outcome,payload) VALUES
        ('${same}','${batch}','${book}',1,'contact_only',${literal({ name: "Matched Owner", phone: "6785000007" })}),
        ('${other}','${batch}','${book}',2,'contact_only',${literal(differentPerson.contact)});`);
    await approveReverseUpload({ admin, actor, batchId: batch, selectedIds: [same, other], maxLookups: 2, maxCostCents: 60, apiKey: "local-fixture-not-a-credential", monthCap: 1000, fetcher: fixture });
    const summary = await reverseUploadSummary(admin, actor, batch);
    const properties = summary.contacts.find((c) => c.id === other)?.searches.at(-1)?.properties ?? [];
    expect(properties).toHaveLength(1);
    expect(properties[0]).toMatchObject({ contactName: "Javier Tello", personName: "Selena A Towers", ownerFlag: true, identity: "mismatch", status: "needs_review" });
    expect(properties[0]?.address).toContain("410 Brook Ln");
    expect(clients()).toBe("0");
  });
  it("the handler refuses to associate the other person's property", async () => {
    await expect(confirmReverseUploadProperty(admin, actor, candidate(other))).rejects.toThrow(/Different person returned for this contact information/);
    expect(clients()).toBe("0"); expect(holds()).toBe("0");
  });
  it("a direct database call is refused too, even with a rewritten name and a confirmation flag on the candidate", async () => {
    const id = candidate(other);
    const direct = await admin.rpc("confirm_upload_reverse_property", { p_property: id, p_actor: actor });
    expect(direct.data).toBeNull(); expect(direct.error?.message).toMatch(/identity_mismatch/);
    sql(`UPDATE upload_reverse_properties SET payload=payload||'{"name":"Selena A Towers","personName":"Javier Tello","identityConfirmed":true}' WHERE id='${id}'`);
    const tampered = await admin.rpc("confirm_upload_reverse_property", { p_property: id, p_actor: actor });
    expect(tampered.error?.message).toMatch(/identity_mismatch/);
    expect(clients()).toBe("0"); expect(holds()).toBe("0");
    expect(sql(`SELECT status FROM upload_reverse_properties WHERE id='${id}'`)).toBe("needs_review");
    expect(sql(`SELECT count(*) FROM upload_staged_rows WHERE batch_id='${batch}'`)).toBe("2");
  });
  it("a same-name result can still be confirmed, and totals keep the file apart from Matchup additions", async () => {
    expect(await confirmReverseUploadProperty(admin, actor, candidate(same))).toEqual({ status: "added", cached: false });
    const s = await getMixedUploadSummary(admin, batch, actor);
    expect(s.totalRows).toBe(2);
    expect(s.counts).toEqual({ contact_only: 2 });
    expect(s.file).toEqual({ paidLookupsWaiting: 0, savedRecordsWaiting: 0 });
    expect(s.matchup).toEqual({ added: 1, waitingApproval: 1, savedRecordsWaiting: 0, alreadyInBook: 0, waitingCapacity: 0, needsReview: 1, notThisPerson: 0 });
    expect(s.spend.paidLookupsWaiting).toBe(1);
    expect(s.rows.filter((r) => r.source === "file")).toHaveLength(2);
    expect(s.rows.filter((r) => r.source === "matchup")).toHaveLength(1);
    expect(sql(`SELECT client_name FROM lender_portfolio_clients WHERE portfolio_id='${book}'`)).toBe("Matched Owner");
  });
  it("'Not this person' keeps the candidate on record, unassociated, and it can no longer be confirmed", async () => {
    const id = candidate(other);
    expect(await dismissReverseUploadProperty(admin, actor, id)).toEqual({ status: "not_this_person" });
    await expect(confirmReverseUploadProperty(admin, actor, id)).rejects.toThrow();
    expect((await admin.rpc("confirm_upload_reverse_property", { p_property: id, p_actor: actor })).error).not.toBeNull();
    await expect(dismissReverseUploadProperty(admin, U(999), id)).rejects.toThrow();
    const s = await getMixedUploadSummary(admin, batch, actor);
    expect(s.matchup).toMatchObject({ added: 1, needsReview: 0, notThisPerson: 1 });
    expect(clients()).toBe("1");
    expect(sql(`SELECT count(*) FROM upload_reverse_searches WHERE batch_id='${batch}'`)).toBe("2");
  });
});

describe("contact-only correction: find, edit and search a retained contact again", () => {
  const actor = U(500), book = U(501), org = U(502), batch = U(503), manager = U(510), stranger = U(511);
  const jeff = U(504), ana = U(505), juan = U(506), pat = U(507);
  const key = "local-fixture-not-a-credential";
  const sent: any[] = [];
  const provider = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)).requests[0]);
    return new Response(JSON.stringify({ result: { data: [{ persons: [] }] } }), { status: 200 });
  });
  const approve = (ids: string[]) => approveReverseUpload({ admin, actor, batchId: batch, selectedIds: ids, maxLookups: ids.length, maxCostCents: ids.length * 30, apiKey: key, monthCap: 1000, fetcher: provider });
  const contact = async (id: string) => (await reverseUploadSummary(admin, actor, batch)).contacts.find((c) => c.id === id)!;
  const payload = (id: string) => JSON.parse(sql(`SELECT payload FROM upload_staged_rows WHERE id='${id}'`));
  const searches = (id: string) => sql(`SELECT count(*) FROM upload_reverse_searches WHERE staged_id='${id}'`);
  const clients = () => sql(`SELECT count(*) FROM lender_portfolio_clients WHERE portfolio_id='${book}'`);
  const used = () => sql(`SELECT org_active_profile_count('${org}')`);
  /** The contact list as one signed-in person sees it. */
  const listAs = (user: string) => JSON.parse(sql(`SET test.uid='${user}'; SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]') FROM book_contact_only_rows('${book}') t`));

  it("setup: one contact uploaded with two emails in one field, already searched by phone only", () => {
    sql(`CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
      CREATE OR REPLACE FUNCTION lender_book_visible(_u uuid,_o uuid,_a uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT _u=_a OR _u='${manager}' $$;
      INSERT INTO lender_orgs(id,org_type,profile_allowance) VALUES('${org}','lender',5);
      INSERT INTO lender_portfolios VALUES('${book}','${org}','${actor}');
      INSERT INTO lender_members VALUES('${actor}','${org}'),('${manager}','${org}');
      INSERT INTO contact_import_batches(id,book_id,created_by,upload_flow,total_rows,counts) VALUES('${batch}','${book}','${actor}','mixed',4,'{"contact_only":4}');
      INSERT INTO upload_staged_rows(id,batch_id,book_id,row_number,outcome,identity_key,payload) VALUES
        ('${jeff}','${batch}','${book}',1,'contact_only','phone:6787000001',${literal({ name: "Jeff Davis", phone: "6787000001", email: "jeff.a@example.com, jeff.b@example.com" })}),
        ('${ana}','${batch}','${book}',2,'contact_only','phone:6787000002',${literal({ name: "Ana Ruiz", phone: "6787000002", email: null })}),
        ('${juan}','${batch}','${book}',3,'contact_only','phone:6787000003',${literal({ name: "Juan Example", phone: "6787000003", email: null })}),
        ('${pat}','${batch}','${book}',4,'contact_only','phone:6787000004',${literal({ name: "Pat Stone", phone: "678-700-0004", email: "not-an-email" })});
      INSERT INTO upload_reverse_searches(batch_id,staged_id,book_id,requested_by,input_phone,input_name,status,estimated_cost_cents)
        VALUES('${batch}','${jeff}','${book}','${actor}','6787000001','Jeff Davis','no_match',0);
      INSERT INTO upload_reverse_searches(id,batch_id,staged_id,book_id,requested_by,input_phone,input_name,status,estimated_cost_cents,persons)
        VALUES('${U(520)}','${batch}','${juan}','${book}','${actor}','6787000003','Juan Example','needs_review',10,'[{"fullName":"Serena Other","propertyOwner":true}]');
      INSERT INTO upload_reverse_properties(id,search_id,person_index,property_key,payload) VALUES('${U(521)}','${U(520)}',0,'9elm|30518',
        '{"name":"Juan Example","address":"9 Elm St","city":"Buford","state":"GA","zip":"30518","address_key":"9elm|30518"}');`);
    expect(clients()).toBe("0");
  });

  it("an invalid supplied email or phone stops the search: nothing is dropped, reserved or sent", async () => {
    const p = await contact(pat);
    expect(p).toMatchObject({ eligible: false, reasonCode: "invalid_identifier", willSend: null });
    expect(p.reason).toMatch(/email/);
    await expect(approve([pat])).rejects.toThrow(/Nothing sent/);
    expect(searches(pat)).toBe("0"); expect(provider).not.toHaveBeenCalled();
    // Jeff's two-emails-in-one-field value is invalid too, and he has no unsearched valid identifier.
    expect(await contact(jeff)).toMatchObject({ eligible: false, reasonCode: "invalid_identifier" });
    await expect(approve([jeff])).rejects.toThrow(/Nothing sent/);
    expect(searches(jeff)).toBe("1"); expect(provider).not.toHaveBeenCalled();
  });

  it("contacts are listed for whoever can see the book, but seeing it does not allow editing", async () => {
    expect(listAs(actor).map((c: any) => [c.contact_name, c.can_edit])).toEqual(expect.arrayContaining([["Jeff Davis", true], ["Ana Ruiz", true]]));
    expect(listAs(actor)).toHaveLength(4);
    expect(listAs(manager).every((c: any) => c.can_edit === false)).toBe(true);
    expect(listAs(manager)).toHaveLength(4);
    expect(listAs(stranger)).toEqual([]);
    const before = payload(jeff);
    for (const who of [manager, stranger]) {
      expect(await updateStagedContact(admin, who, { stagedId: jeff, name: "Changed", phone: "6787000001", email: "x@example.com" })).toEqual({ ok: false, code: "contact_not_found" });
      // An unauthorized caller learns nothing from validation either.
      expect(await updateStagedContact(admin, who, { stagedId: jeff, name: "", phone: "1", email: "bad" })).toEqual({ ok: false, code: "contact_not_found" });
    }
    const direct = await admin.rpc("update_staged_contact", { p_staged: jeff, p_actor: manager, p_name: "Changed", p_phone: "6787000001", p_email: "" });
    expect(direct.error?.message).toMatch(/contact_not_found/);
    expect(payload(jeff)).toEqual(before);
  });

  it("an edit with an invalid, multiple or duplicate identifier is refused and changes nothing", async () => {
    const before = payload(jeff);
    const edit = (v: { name?: string; phone?: string; email?: string }) => updateStagedContact(admin, actor, { stagedId: jeff, name: "Jeff Davis", phone: "6787000001", email: "", ...v });
    expect(await edit({ email: "jeff.a@example.com, jeff.b@example.com" })).toEqual({ ok: false, code: "multiple_emails" });
    expect(await edit({ email: "jeff.b@" })).toEqual({ ok: false, code: "invalid_email" });
    expect(await edit({ phone: "555-01" })).toEqual({ ok: false, code: "invalid_phone" });
    expect(await edit({ phone: "", email: "" })).toEqual({ ok: false, code: "identifier_required" });
    expect(await edit({ name: "  " })).toEqual({ ok: false, code: "name_required" });
    expect(await edit({ phone: "6787000002" })).toEqual({ ok: false, code: "duplicate_contact" });
    // The database rule refuses bad values on its own, without the app's validation in front of it.
    expect((await admin.rpc("update_staged_contact", { p_staged: jeff, p_actor: actor, p_name: "Jeff Davis", p_phone: "6787000001", p_email: "a@b.com, c@d.com" })).error?.message).toMatch(/invalid_email/);
    expect(payload(jeff)).toEqual(before);
  });

  it("a valid edit keeps the same record, the uploaded values and the history, and triggers no search, lookup or capacity use", async () => {
    const capacity = used(), counts = sql(`SELECT counts::text||'|'||total_rows FROM contact_import_batches WHERE id='${batch}'`);
    expect(await updateStagedContact(admin, actor, { stagedId: jeff, name: "Jeff Davis", phone: "(678) 700-0001", email: " Jeff.B@Example.com " }))
      .toEqual({ ok: true, name: "Jeff Davis", phone: "6787000001", email: "jeff.b@example.com" });
    const p = payload(jeff);
    expect(p).toMatchObject({ name: "Jeff Davis", phone: "6787000001", email: "jeff.b@example.com" });
    expect(p.uploaded).toEqual({ name: "Jeff Davis", phone: "6787000001", email: "jeff.a@example.com, jeff.b@example.com" });
    expect(sql(`SELECT batch_id||'|'||row_number||'|'||outcome||'|'||identity_key FROM upload_staged_rows WHERE id='${jeff}'`)).toBe(`${batch}|1|contact_only|phone:6787000001`);
    // A second edit never overwrites the values as uploaded.
    await updateStagedContact(admin, actor, { stagedId: jeff, name: "Jeffrey Davis", phone: "6787000001", email: "jeff.b@example.com" });
    expect(payload(jeff).uploaded.email).toBe("jeff.a@example.com, jeff.b@example.com");
    expect(sql(`SELECT count(*) FROM upload_staged_rows WHERE batch_id='${batch}'`)).toBe("4");
    expect(searches(jeff)).toBe("1");
    expect(sql(`SELECT input_name||'|'||input_phone||'|'||coalesce(input_email,'-') FROM upload_reverse_searches WHERE staged_id='${jeff}'`)).toBe("Jeff Davis|6787000001|-");
    expect(provider).not.toHaveBeenCalled(); expect(vi.mocked(fetch)).not.toHaveBeenCalled();
    expect(clients()).toBe("0"); expect(used()).toBe(capacity);
    expect(sql(`SELECT count(*) FROM enrichment_intake_holds WHERE batch_id='${batch}'`)).toBe("0");
    expect(sql(`SELECT count(*) FROM property_enrichment_queue WHERE portfolio_id='${book}'`)).toBe("0");
    expect(sql(`SELECT counts::text||'|'||total_rows FROM contact_import_batches WHERE id='${batch}'`)).toBe(counts);
  });

  it("only the never-searched identifier qualifies, and the preview names exactly what will be sent", async () => {
    const c = await contact(jeff);
    expect(c).toMatchObject({ name: "Jeffrey Davis", eligible: true, corrected: true, willSend: { phone: null, email: "jeff.b@example.com" } });
    expect(c.searches).toHaveLength(1);
    expect(c.searches[0]?.input).toEqual({ name: "Jeff Davis", phone: "6787000001", email: null });
  });

  it("a renamed contact or a changed combination of already-searched identifiers does not qualify", async () => {
    sql(`INSERT INTO upload_reverse_searches(batch_id,staged_id,book_id,requested_by,input_phone,input_name,status,estimated_cost_cents)
      VALUES('${batch}','${ana}','${book}','${actor}','6787000002','Ana Ruiz','no_match',0);
      INSERT INTO batchdata_reverse_lookups(org_id,input_email,status,estimated_cost_cents) VALUES('${org}','ana.lab@example.com','no_match',0)`);
    expect(await updateStagedContact(admin, actor, { stagedId: ana, name: "Ana M Ruiz", phone: "6787000002", email: "" })).toMatchObject({ ok: true });
    expect(await contact(ana)).toMatchObject({ eligible: false, reasonCode: "already_searched", willSend: null });
    // Phone searched on this contact + email searched elsewhere in the workspace: a new pair, nothing new.
    expect(await updateStagedContact(admin, actor, { stagedId: ana, name: "Ana M Ruiz", phone: "6787000002", email: "ana.lab@example.com" })).toMatchObject({ ok: true });
    expect(await contact(ana)).toMatchObject({ eligible: false, reasonCode: "already_searched" });
    expect(await approve([ana])).toEqual({ sent: 0, maxCostCents: 0 });
    expect((await admin.rpc("reserve_upload_reverse", { p_batch: batch, p_actor: actor, p_items: [{ stagedId: ana, phone: null, email: "ana.lab@example.com" }], p_max_lookups: 1, p_max_cost_cents: 30, p_month_cap: 1000 })).error?.message).toMatch(/Previously searched/);
    expect(searches(ana)).toBe("1"); expect(provider).not.toHaveBeenCalled();
  });

  it("an explicitly approved corrected search sends only the new identifier, once, and keeps the earlier search", async () => {
    expect(await approve([jeff])).toEqual({ sent: 1, maxCostCents: 30 });
    expect(sent).toHaveLength(1);
    expect(sent[0].email).toBe("jeff.b@example.com"); expect(sent[0].phone).toBeUndefined();
    expect(sql(`SELECT string_agg(coalesce(input_phone,'-')||'/'||coalesce(input_email,'-')||'/'||input_name||'/'||status,',' ORDER BY created_at) FROM upload_reverse_searches WHERE staged_id='${jeff}'`))
      .toBe("6787000001/-/Jeff Davis/no_match,-/jeff.b@example.com/Jeffrey Davis/no_match");
    expect(await approve([jeff])).toEqual({ sent: 0, maxCostCents: 0 });
    expect(await contact(jeff)).toMatchObject({ eligible: false, reasonCode: "already_searched" });
    expect(sent).toHaveLength(1);
  });

  it("simultaneous reservations of the same new identifier produce exactly one search", async () => {
    await updateStagedContact(admin, actor, { stagedId: ana, name: "Ana M Ruiz", phone: "6787000002", email: "ana.new@example.com" });
    const run = promisify(execFile);
    const q = `SELECT reserve_upload_reverse('${batch}','${actor}','[{"stagedId":"${ana}","email":"ana.new@example.com"}]',1,30,1000)`;
    const results = await Promise.all(Array.from({ length: 6 }, () => run("psql", [...args, "-d", "reverse_flow", "-c", q], { encoding: "utf8" })));
    const dispatched = results.flatMap((r) => JSON.parse(r.stdout.trim()).dispatchIds as string[]);
    expect(dispatched).toHaveLength(1);
    expect(sql(`SELECT count(*) FROM upload_reverse_searches WHERE staged_id='${ana}' AND input_email='ana.new@example.com'`)).toBe("1");
    expect(sql(`SELECT status FROM upload_reverse_searches WHERE id='${dispatched[0]}'`)).toBe("reserved");
  });

  it("an uncertain or held earlier search blocks any new search for that contact, even with a new identifier", async () => {
    // Ana's reserved-but-undispatched search above is a held outcome.
    await updateStagedContact(admin, actor, { stagedId: ana, name: "Ana M Ruiz", phone: "6787000099", email: "ana.new@example.com" });
    expect(await contact(ana)).toMatchObject({ eligible: false, reasonCode: "unresolved", willSend: null });
    expect(await approve([ana])).toEqual({ sent: 0, maxCostCents: 0 });
    const direct = await admin.rpc("reserve_upload_reverse", { p_batch: batch, p_actor: actor, p_items: [{ stagedId: ana, phone: "6787000099", email: null }], p_max_lookups: 1, p_max_cost_cents: 30, p_month_cap: 1000 });
    expect(direct.error?.message).toMatch(/unresolved_search/);
    sql(`UPDATE upload_reverse_searches SET status='provider_error' WHERE staged_id='${ana}' AND status='reserved'`);
    expect(await contact(ana)).toMatchObject({ eligible: false, reasonCode: "unresolved" });
    expect(sent).toHaveLength(1);
  });

  it("the monthly cap still applies to a corrected search", async () => {
    sql(`UPDATE upload_staged_rows SET payload=payload||'{"email":"pat.ok@example.com"}' WHERE id='${pat}'`);
    await expect(approveReverseUpload({ admin, actor, batchId: batch, selectedIds: [pat], maxLookups: 1, maxCostCents: 30, apiKey: key, monthCap: 1, fetcher: provider })).rejects.toThrow(/Nothing sent/);
    expect(searches(pat)).toBe("0"); expect(sent).toHaveLength(1);
  });

  it("renaming a contact to the returned person's name cannot make an old mismatched candidate confirmable", async () => {
    expect(await updateStagedContact(admin, actor, { stagedId: juan, name: "Serena Other", phone: "6787000003", email: "" })).toMatchObject({ ok: true });
    const property = (await contact(juan)).searches[0]?.properties[0];
    expect(property).toMatchObject({ contactName: "Juan Example", personName: "Serena Other", identity: "mismatch", status: "needs_review" });
    await expect(confirmReverseUploadProperty(admin, actor, U(521))).rejects.toThrow(/Different person returned for this contact information/);
    expect((await admin.rpc("confirm_upload_reverse_property", { p_property: U(521), p_actor: actor })).error?.message).toMatch(/identity_mismatch/);
    expect(clients()).toBe("0");
    expect(sql(`SELECT status FROM upload_reverse_properties WHERE id='${U(521)}'`)).toBe("needs_review");
    expect(sql(`SELECT input_name FROM upload_reverse_searches WHERE id='${U(520)}'`)).toBe("Juan Example");
  });

  it("a contact leaves the contact-only list once its property is associated, and is counted once as a client", async () => {
    sql(`UPDATE upload_reverse_searches SET status='matched',persons='[{"fullName":"Jeffrey Davis","propertyOwner":true}]' WHERE staged_id='${jeff}' AND input_email='jeff.b@example.com';
      INSERT INTO upload_reverse_properties(id,search_id,person_index,property_key,payload)
        SELECT '${U(522)}',id,0,'5oak|30518','{"name":"Jeffrey Davis","address":"5 Oak St","city":"Buford","state":"GA","zip":"30518","address_key":"5oak|30518"}'
        FROM upload_reverse_searches WHERE staged_id='${jeff}' AND input_email='jeff.b@example.com'`);
    expect(listAs(actor).map((c: any) => c.contact_name)).toContain("Jeffrey Davis");
    expect(await confirmReverseUploadProperty(admin, actor, U(522))).toEqual({ status: "added", cached: false });
    expect(listAs(actor).map((c: any) => c.contact_name).sort()).toEqual(["Ana M Ruiz", "Pat Stone", "Serena Other"]);
    expect(clients()).toBe("1"); expect(used()).toBe("1");
    // Associated contacts are no longer edited here; the client record is the one to maintain.
    expect(await updateStagedContact(admin, actor, { stagedId: jeff, name: "Other", phone: "6787000001", email: "" })).toEqual({ ok: false, code: "contact_not_editable" });
  });
});
