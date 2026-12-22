// Server-side reads for the batched client-list importer. Read-only: nothing
// here writes a row, queues a lookup or contacts anyone.
import { addressKey } from "./agent-discovery";
import type { ServerOutcome } from "./client-import";
import { normalizeEmail, normalizePhone, type UploadRow } from "./upload-intake";

/** email:/phone: identities of one person, the same spelling the kept-contact rows use. */
export function contactKeys(r: { email?: string | null; phone?: string | null }): string[] {
  const e = normalizeEmail(r.email), p = normalizePhone(r.phone);
  return [...(e ? [`email:${e}`] : []), ...(p ? [`phone:${p}`] : [])];
}

const chunks = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** Contacts already kept without an address in this book, by identity (identity -> kept row id). */
export async function keptContacts(admin: any, portfolioId: string, keys: string[], outcomes = ["contact_only", "waiting_capacity"]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const part of chunks([...new Set(keys)], 150)) {
    // eslint-disable-next-line no-await-in-loop
    const { data, error } = await admin.from("upload_staged_rows").select("id, identity_key")
      .eq("book_id", portfolioId).in("outcome", outcomes).is("promoted_at", null).in("identity_key", part);
    if (error) throw new Error("Could not read your client book. Please try again.");
    for (const r of (data ?? []) as any[]) if (r.identity_key) out.set(r.identity_key, r.id);
  }
  return out;
}

const STAGED: Record<string, ServerOutcome> = {
  added_cached: "added", added_needs_lookup: "added", contact_only: "contact_saved", waiting_capacity: "held",
  duplicate_in_file: "duplicate_in_file", already_uploaded: "existing", unusable: "incomplete", suppressed: "suppressed",
};
const HOUSEHOLD: Record<string, ServerOutcome> = {
  new_property: "added", existing_property: "existing", additional_contact: "existing", exact_duplicate: "duplicate_in_file",
  needs_review: "review", waiting_for_capacity: "held", invalid_address: "incomplete", suppressed: "suppressed",
};

/** The saved outcome of every row of one upload batch, by its row number in that batch. */
export async function savedOutcomes(admin: any, table: "upload_staged_rows" | "contact_import_rows", batchId: string): Promise<Map<number, ServerOutcome>> {
  const out = new Map<number, ServerOutcome>();
  const names = table === "upload_staged_rows" ? STAGED : HOUSEHOLD;
  for (let from = 0; ; from += 1000) {
    // eslint-disable-next-line no-await-in-loop
    const { data, error } = await admin.from(table).select("row_number, outcome").eq("batch_id", batchId).order("row_number", { ascending: true }).range(from, from + 999);
    if (error) throw new Error("The list was saved, but its results could not be read. Check your client list before uploading again.");
    for (const r of (data ?? []) as any[]) out.set(Number(r.row_number), names[String(r.outcome)] ?? "failed");
    if ((data ?? []).length < 1000) return out;
  }
}

/**
 * Keeps the named rows that have no address but a valid email or phone as
 * contacts in the caller's own book, through the shared stage_mixed_upload rule
 * (own-book check; contact rows only — no home, no capacity, no lookup, no hold
 * released). Sets an outcome for every address-less row not decided yet.
 */
export async function keepContactRows(opts: {
  admin: any; portfolioId: string; userId: string; flow: "agent" | "lender"; csv: string;
  lines: UploadRow[]; outcomes: Map<number, ServerOutcome>;
}): Promise<{ saved: number; batchId: string | null }> {
  const { admin, portfolioId, outcomes } = opts;
  const open = opts.lines.filter((l) => !l.address && !outcomes.has(l.rowNumber));
  const usable = open.filter((l) => l.name.trim() && contactKeys(l).length > 0);
  for (const l of open) if (!usable.includes(l)) outcomes.set(l.rowNumber, "incomplete");
  if (!usable.length) return { saved: 0, batchId: null };

  const { partitionSuppressedBatch } = await import("./suppression.server");
  const { allowed, suppressed } = await partitionSuppressedBatch(admin, usable, (r) => ({ email: r.email ?? null, phone: r.phone ?? null, street: null, zip: null }));
  for (const l of suppressed) outcomes.set(l.rowNumber, "suppressed");
  if (!allowed.length) return { saved: 0, batchId: null };

  const book = await readBookRows(admin, portfolioId, "id, client_email, client_phone", true);
  const known = new Set<string>(book.flatMap((c: any) => contactKeys({ email: c.client_email, phone: c.client_phone })));
  for (const k of (await keptContacts(admin, portfolioId, allowed.flatMap(contactKeys))).keys()) known.add(k);
  const seen = new Set<string>();
  const fresh: UploadRow[] = [];
  for (const l of allowed) {
    const keys = contactKeys(l);
    if (keys.some((k) => known.has(k))) outcomes.set(l.rowNumber, "existing");
    else if (keys.some((k) => seen.has(k))) outcomes.set(l.rowNumber, "duplicate_in_file");
    else { keys.forEach((k) => seen.add(k)); fresh.push(l); }
  }
  if (!fresh.length) return { saved: 0, batchId: null };

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`list-contacts\n${opts.csv}`));
  const sha = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const { data, error } = await admin.rpc("stage_mixed_upload", {
    p_book: portfolioId, p_actor: opts.userId, p_file_sha256: sha, p_flow: opts.flow,
    p_rows: fresh.map((l) => ({
      row_number: l.rowNumber, outcome: "contact_only", identity_key: contactKeys(l)[0], cached: false,
      payload: { name: l.name.trim(), address: null, city: l.city, state: l.state, zip: l.zip, email: l.email, phone: l.phone, source: "list_upload" },
    })),
  });
  if (error) { for (const l of fresh) outcomes.set(l.rowNumber, "failed"); return { saved: 0, batchId: null }; }
  const batchId = ((data as any)?.batch_id ?? null) as string | null;
  const saved = batchId ? await savedOutcomes(admin, "upload_staged_rows", batchId) : new Map<number, ServerOutcome>();
  let n = 0;
  for (const l of fresh) { const o = saved.get(l.rowNumber) ?? "failed"; outcomes.set(l.rowNumber, o); if (o === "contact_saved") n += 1; }
  return { saved: n, batchId };
}

/**
 * When a row with an address is now a home in this book and the same person was
 * kept earlier as a contact without one, the kept contact is closed and pointed
 * at that home, so the person is listed once. Runs no lookup and changes no home.
 */
export async function linkKeptContacts(admin: any, portfolioId: string, lines: UploadRow[], outcomes: Map<number, ServerOutcome>): Promise<number> {
  const homes = lines.filter((l) => l.address && contactKeys(l).length > 0 && ["added", "existing"].includes(outcomes.get(l.rowNumber) ?? ""));
  if (!homes.length) return 0;
  const kept = await keptContacts(admin, portfolioId, homes.flatMap(contactKeys), ["contact_only"]);
  if (!kept.size) return 0;
  const matched = homes.filter((l) => contactKeys(l).some((k) => kept.has(k)));
  const byAddress = new Map<string, string>();
  for (const part of chunks([...new Set(matched.map((l) => l.address))], 100)) {
    // eslint-disable-next-line no-await-in-loop
    const { data } = await admin.from("lender_portfolio_clients").select("id, address_line1, zip")
      .eq("portfolio_id", portfolioId).is("archived_at", null).in("address_line1", part);
    for (const c of (data ?? []) as any[]) byAddress.set(`${c.address_line1}|${String(c.zip ?? "").slice(0, 5)}`, c.id);
  }
  let linked = 0;
  for (const l of matched) {
    const clientId = byAddress.get(`${l.address}|${String(l.zip ?? "").slice(0, 5)}`);
    if (!clientId) continue;
    for (const k of contactKeys(l)) {
      const id = kept.get(k);
      if (!id) continue;
      // eslint-disable-next-line no-await-in-loop
      const { error } = await admin.from("upload_staged_rows").update({ promoted_at: new Date().toISOString(), client_id: clientId }).eq("id", id).is("promoted_at", null);
      if (!error) { linked += 1; kept.delete(k); }
    }
  }
  return linked;
}

/** One outcome per sent row, in file order; a row nothing decided is reported as not saved. */
export const outcomeList = (lines: UploadRow[], outcomes: Map<number, ServerOutcome>): ServerOutcome[] =>
  lines.map((l) => outcomes.get(l.rowNumber) ?? (l.name.trim() && l.address ? "failed" : "incomplete"));

/** Every row of one book, read page by page (the Data API returns at most 1,000 rows per response). */
export async function readBookRows(admin: any, portfolioId: string, cols: string, activeOnly: boolean): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    let q = admin.from("lender_portfolio_clients").select(cols).eq("portfolio_id", portfolioId);
    if (activeOnly) q = q.is("archived_at", null);
    // eslint-disable-next-line no-await-in-loop
    const { data, error } = await q.order("id", { ascending: true }).range(from, from + 999);
    if (error) throw new Error("Could not read your client book. Please try again.");
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) return out;
  }
}

export type PreviewRow = { row: number; address: string; city: string; state: string; zip: string; email: string; phone: string };

/**
 * Which rows are already in the caller's book or on the opt-out register, and
 * how much capacity is left. The importers re-check all of this when saving.
 */
export async function previewClientImport(opts: {
  admin: any; userDb: any; userId: string; portfolioId: string; workspace: "agent" | "lender"; rows: PreviewRow[];
}): Promise<{ existing: number[]; suppressed: number[]; capacityRemaining: number | null; keepsContacts: boolean }> {
  const { admin, userDb, portfolioId, workspace, rows } = opts;
  const { partitionSuppressedBatch } = await import("./suppression.server");
  const { suppressed } = await partitionSuppressedBatch(admin, rows, (r) => ({ email: r.email || null, phone: r.phone || null, street: r.address, zip: r.zip || null }));

  const book = await readBookRows(admin, portfolioId, "id, address_key, address_line1, city, state, zip, client_email, client_phone, archived_at", workspace === "agent");
  const contacts = new Set<string>(book.filter((c: any) => !c.archived_at).flatMap((c: any) => contactKeys({ email: c.client_email, phone: c.client_phone })));
  for (const k of (await keptContacts(admin, portfolioId, rows.filter((r) => !r.address).flatMap(contactKeys))).keys()) contacts.add(k);
  const keys = new Set<string>(), emails = new Set<string>();
  for (const c of book) {
    keys.add(addressKey({ address: c.address_line1 ?? "", zip: c.zip, city: c.city, state: c.state }));
    if (c.address_key) keys.add(c.address_key);
    if (c.client_email) emails.add(String(c.client_email).trim().toLowerCase());
  }
  const existing = rows.filter((r) =>
    (!r.address && contactKeys(r).some((k) => contacts.has(k))) ||
    (r.address && keys.has(addressKey(r))) || (workspace === "lender" && r.email && emails.has(r.email.trim().toLowerCase())),
  ).map((r) => r.row);

  let capacityRemaining: number | null = null;
  const { remainingCreditsForPortfolio } = await import("./credits-stats.server");
  capacityRemaining = await remainingCreditsForPortfolio(userDb, portfolioId);
  if (capacityRemaining == null) {
    const { data: p } = await admin.from("lender_portfolios").select("lender_org_id").eq("id", portfolioId).maybeSingle();
    if (p?.lender_org_id) {
      const { poolInputFor } = await import("./capacity.server");
      const { summarizePool } = await import("./profile-pool");
      const s = summarizePool(await poolInputFor(p.lender_org_id));
      capacityRemaining = Math.max(0, s.totalCapacity - s.lenderUsed - s.agentAllocated);
    }
  }
  const { mixedUploadEnabled } = await import("./mixed-upload.server");
  return { existing, suppressed: suppressed.map((r) => r.row), capacityRemaining, keepsContacts: mixedUploadEnabled(opts.userId) };
}
