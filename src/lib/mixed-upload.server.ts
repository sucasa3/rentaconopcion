/**
 * Mixed-list upload execution (agent + lender). Disabled unless the actor is
 * listed in MIXED_UPLOAD_USER_IDS. Requires the unapplied review migration
 * docs/release-candidates/mixed-upload-migration.sql — never runs provider IO.
 */
import {
  addressKey as plannerAddressKey,
  mixedUploadEnabledFor,
  parseUploadCsv,
  planUpload,
  stagePayload,
  type UploadRole,
} from "./upload-intake";

export const LOOKUP_ESTIMATE_CENTS = 10;

export function mixedUploadEnabled(userId: string): boolean {
  return mixedUploadEnabledFor(userId, process.env.MIXED_UPLOAD_USER_IDS);
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function runMixedUpload(opts: {
  admin: any;
  portfolioId: string;
  actorId: string;
  role: UploadRole;
  csv: string;
}) {
  const { admin, portfolioId, actorId, role, csv } = opts;
  const { rows } = parseUploadCsv(csv);
  const { addressKey: legacyKey } = await import("./agent-discovery");
  const { partitionSuppressed } = await import("./suppression.server");
  const { suppressed } = await partitionSuppressed(admin, rows, (r) => ({
    email: r.email ?? null, phone: r.phone ?? null, street: r.address, zip: r.zip ?? null,
  }));
  const suppressedNums = new Set(suppressed.map((r) => r.rowNumber));

  // Existing identities in this book: live homes + kept contact-only/waiting rows.
  const [{ data: clients }, { data: staged }] = await Promise.all([
    admin.from("lender_portfolio_clients").select("address_line1, city, state, zip, client_email, client_phone")
      .eq("portfolio_id", portfolioId).is("archived_at", null),
    admin.from("upload_staged_rows").select("identity_key")
      .eq("book_id", portfolioId).in("outcome", ["contact_only", "waiting_capacity"]).is("promoted_at", null),
  ]);
  const existing = new Set<string>();
  for (const c of (clients ?? []) as any[]) {
    const k = plannerAddressKey({ address: c.address_line1 ?? "", zip: c.zip, city: c.city, state: c.state });
    if (k) existing.add(k);
    if (c.client_email) existing.add(`email:${String(c.client_email).trim().toLowerCase()}`);
    const p = String(c.client_phone ?? "").replace(/\D/g, "").slice(-10);
    if (p.length === 10) existing.add(`phone:${p}`);
  }
  for (const s of (staged ?? []) as any[]) if (s.identity_key) existing.add(s.identity_key);

  // Saved property records, matched by street + ZIP.
  const zips = [...new Set(rows.map((r) => (r.zip ?? "").slice(0, 5)).filter(Boolean))];
  const cached = new Set<string>();
  for (let i = 0; i < zips.length; i += 200) {
    const { data } = await admin.from("property_intel").select("address_line1, zip, avm, detail")
      .in("zip", zips.slice(i, i + 200));
    for (const p of (data ?? []) as any[]) {
      if (!p.avm && !p.detail) continue;
      const k = plannerAddressKey({ address: String(p.address_line1 ?? "").split(",")[0], zip: p.zip, city: null, state: null });
      if (k) cached.add(k);
    }
  }

  const live = rows.filter((r) => !suppressedNums.has(r.rowNumber));
  // Capacity is advisory here; stage_mixed_upload re-enforces it under an org lock.
  const plan = planUpload({
    role, rows: live, existingKeys: existing, cachedAddressKeys: cached,
    capacityRemaining: Number.MAX_SAFE_INTEGER, approvedLookups: 0, lookupCostCents: LOOKUP_ESTIMATE_CENTS,
  });
  const suppressedResults = rows.filter((r) => suppressedNums.has(r.rowNumber))
    .map((r) => ({ rowNumber: r.rowNumber, outcome: "unusable" as const, key: null, reason: "suppressed" }));
  const allPlan = { ...plan, results: [...plan.results, ...suppressedResults].sort((a, b) => a.rowNumber - b.rowNumber) };
  const payload = stagePayload(allPlan, rows, (r) => legacyKey(r as any), suppressedNums);

  const { data, error } = await admin.rpc("stage_mixed_upload", {
    p_book: portfolioId, p_actor: actorId, p_file_sha256: await sha256(csv), p_flow: role, p_rows: payload,
  });
  if (error) throw new Error(error.message);
  const counts = ((data as any)?.counts ?? {}) as Record<string, number>;
  const needs = counts.added_needs_lookup ?? 0;
  return {
    batchId: (data as any)?.batch_id as string,
    replayed: !!(data as any)?.replayed,
    totalRows: rows.length,
    counts,
    spend: {
      lookupsAwaitingApproval: needs,
      estimatedCents: needs * LOOKUP_ESTIMATE_CENTS,
      approvalRequired: needs > 0,
    },
  };
}

type StagedTotalsRow = { id?: string | null; row_number: number; outcome: string; cached?: boolean | null; client_id?: string | null };

/**
 * Keeps the file's own rows apart from homes added afterwards through Matchup.
 * Matchup duplicates and capacity waits never become staged rows, so they are
 * counted from the candidates themselves.
 */
export function uploadSourceTotals(
  rows: StagedTotalsRow[], totalRows: number, held: Set<string>,
  candidates: { status: string; staged_id?: string | null }[],
) {
  const matchupRowIds = new Set(candidates.map((c) => c.staged_id).filter((v): v is string => !!v));
  const isMatchup = (r: StagedTotalsRow) => (!!r.id && matchupRowIds.has(r.id)) || r.row_number > totalRows;
  const file = { paidLookupsWaiting: 0, savedRecordsWaiting: 0 };
  const matchup = { added: 0, waitingApproval: 0, savedRecordsWaiting: 0, alreadyInBook: 0, waitingCapacity: 0, needsReview: 0, notThisPerson: 0 };
  for (const r of rows) {
    const fromMatchup = isMatchup(r);
    if (fromMatchup && (r.outcome === "added_cached" || r.outcome === "added_needs_lookup")) matchup.added++;
    if (!r.client_id || !held.has(r.client_id)) continue;
    if (fromMatchup) { if (r.cached) matchup.savedRecordsWaiting++; else matchup.waitingApproval++; }
    else if (r.cached) file.savedRecordsWaiting++; else file.paidLookupsWaiting++;
  }
  for (const c of candidates) {
    if (c.status === "already_in_book") matchup.alreadyInBook++;
    else if (c.status === "waiting_capacity") matchup.waitingCapacity++;
    else if (c.status === "needs_review") matchup.needsReview++;
    else if (c.status === "not_this_person") matchup.notThisPerson++;
  }
  return { file, matchup, isMatchup };
}

/** Upload results for the uploader: every row's outcome plus what still waits for spending approval. */
export async function getMixedUploadSummary(admin: any, batchId: string, actorId: string) {
  const { data: batch } = await admin.from("contact_import_batches")
    .select("id, book_id, total_rows, counts, created_at, upload_flow, spend_approved_lookups, spend_approved_at")
    .eq("id", batchId).eq("upload_flow", "mixed").maybeSingle();
  if (!batch) throw new Error("Upload not found.");
  const { data: book } = await admin.from("lender_portfolios").select("assigned_user_id").eq("id", batch.book_id).maybeSingle();
  if (!book || book.assigned_user_id !== actorId) throw new Error("Upload not found.");
  const [{ data: rows }, { data: holds }, { data: searches }] = await Promise.all([
    admin.from("upload_staged_rows").select("id, row_number, outcome, cached, payload, client_id")
      .eq("batch_id", batchId).order("row_number").limit(5000),
    admin.from("enrichment_intake_holds").select("client_id").eq("batch_id", batchId).is("released_at", null).limit(5000),
    admin.from("upload_reverse_searches").select("id").eq("batch_id", batchId).limit(5000),
  ]);
  const searchIds = ((searches ?? []) as any[]).map((s) => s.id as string);
  const { data: candidates } = searchIds.length
    ? await admin.from("upload_reverse_properties").select("status, staged_id").in("search_id", searchIds).limit(5000)
    : { data: [] };
  const held = new Set<string>(((holds ?? []) as any[]).map((h) => h.client_id));
  const totals = uploadSourceTotals((rows ?? []) as StagedTotalsRow[], batch.total_rows as number, held, (candidates ?? []) as any[]);
  let paidHeld = 0, cachedHeld = 0;
  const list = ((rows ?? []) as any[]).map((r) => {
    const waiting = r.client_id && held.has(r.client_id);
    if (waiting) { if (r.cached) cachedHeld++; else paidHeld++; }
    const p = r.payload ?? {};
    return {
      row: r.row_number as number,
      outcome: r.outcome as string,
      name: (p.name as string) ?? null,
      address: [p.address, p.city, p.state].filter(Boolean).join(", ") || null,
      waitingForApproval: !!waiting && !r.cached,
      waitingForSavedRecord: !!waiting && !!r.cached,
      source: (totals.isMatchup(r) ? "matchup" : "file") as "matchup" | "file",
    };
  });
  return {
    batchId,
    createdAt: batch.created_at as string,
    totalRows: batch.total_rows as number,
    counts: (batch.counts ?? {}) as Record<string, number>,
    approvedLookups: (batch.spend_approved_lookups ?? 0) as number,
    approvedAt: (batch.spend_approved_at ?? null) as string | null,
    spend: { paidLookupsWaiting: paidHeld, savedRecordsWaiting: cachedHeld, unitCents: LOOKUP_ESTIMATE_CENTS,
      maxCents: paidHeld * LOOKUP_ESTIMATE_CENTS },
    file: totals.file,
    matchup: totals.matchup,
    rows: list.filter((r) => r.source === "matchup" || r.row <= batch.total_rows),
  };
}

export async function approveMixedUploadSpend(opts: {
  admin: any; batchId: string; actorId: string; maxLookups: number; maxCostCents: number; note?: string;
}) {
  if (opts.maxLookups * LOOKUP_ESTIMATE_CENTS > opts.maxCostCents) {
    throw new Error("Approved lookups exceed the confirmed spending limit.");
  }
  const { data, error } = await opts.admin.rpc("approve_upload_spend", {
    p_batch: opts.batchId, p_actor: opts.actorId, p_max_lookups: opts.maxLookups,
    p_max_cost_cents: opts.maxCostCents, p_note: opts.note ?? null,
  });
  if (error) throw new Error(error.message);
  return data as { released: number; paid_lookups: number; cached_reuse: number; max_cost_cents: number; grant_id: string | null };
}
