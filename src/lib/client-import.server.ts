// Server-side reads for the batched client-list importer. Read-only: nothing
// here writes a row, queues a lookup or contacts anyone.
import { addressKey } from "./agent-discovery";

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

  const book = await readBookRows(admin, portfolioId, "id, address_key, address_line1, city, state, zip, client_email", workspace === "agent");
  const keys = new Set<string>(), emails = new Set<string>();
  for (const c of book) {
    keys.add(addressKey({ address: c.address_line1 ?? "", zip: c.zip, city: c.city, state: c.state }));
    if (c.address_key) keys.add(c.address_key);
    if (c.client_email) emails.add(String(c.client_email).trim().toLowerCase());
  }
  const existing = rows.filter((r) =>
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
