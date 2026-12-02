/**
 * The single sanctioned loader for canonical homeowner facts.
 *
 * Reads only the cached property record (never a provider call) and resolves
 * value / balance / equity through the shared Value Engine + equity resolver,
 * exactly as the opportunity engine does. Every professional surface that
 * needs a number about a home calls this.
 */

import { normalizeAddress } from "@/lib/attom.server";
import {
  computeEquityRibbon,
  extractAvm,
  extractDetail,
  extractMortgage,
  extractPermits,
  extractSales,
  extractTax,
} from "@/lib/valuation.server";
import { emptyClientFacts, type ClientFacts } from "@/lib/client-facts";

export type FactClientRow = {
  id: string;
  client_name?: string | null;
  address_line1?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  close_date?: string | null;
  rate_at_close?: number | null;
  notes?: string | null;
};

/** Uploaded rates the backfill filled from market averages ("rate est. (PMMS)")
 *  are not the borrower's actual loan rate and never count as rate evidence. */
export function uploadedLoanRate(c: FactClientRow): number | null {
  if (c.rate_at_close == null) return null;
  if (c.notes && /rate est\.|pmms/i.test(c.notes)) return null;
  return c.rate_at_close;
}

const INTEL_COLUMNS =
  "address_normalized, address_line1, avm, detail, tax, sales, mortgage, permits, owner";

function fullKey(c: FactClientRow): string {
  const tail = [c.city, [c.state, c.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return normalizeAddress([c.address_line1, tail].filter(Boolean).join(", "));
}

function yearsSince(date: string | null | undefined): number | null {
  if (!date) return null;
  const t = Date.parse(date);
  if (Number.isNaN(t)) return null;
  return Math.max(0, (Date.now() - t) / (365.25 * 24 * 3600 * 1000));
}

function taxChange(raw: unknown): number | null {
  const rows: any[] = Array.isArray((raw as any)?.property)
    ? (raw as any).property.map((r: any) => r?.assessment?.tax).filter(Boolean)
    : [];
  const latest = rows[0]?.taxamt ?? null;
  const prev = rows[1]?.taxamt ?? null;
  if (!latest || !prev) return null;
  return Math.round(((latest - prev) / prev) * 1000) / 10;
}

function ownerOccupied(row: any): boolean | null {
  const p = row?.owner?.property?.[0] ?? null;
  const ind: string | null = p?.summary?.absenteeInd ?? null;
  if (ind) return !/absentee/i.test(ind);
  const mailing = p?.address?.mailingAddressOneLine ?? null;
  const site = p?.address?.oneLine ?? null;
  if (typeof mailing === "string" && typeof site === "string" && mailing && site) {
    return normalizeAddress(mailing) === normalizeAddress(site);
  }
  return null;
}

/** Owner name stored on the property record, whatever provider shape it came in. */
function ownerNameOnRecord(row: any): string | null {
  const direct = row?.owner?.ownerName;
  if (typeof direct === "string" && direct.trim()) return direct.trim();
  const p = row?.owner?.property?.[0];
  const n = p?.owner?.owner1?.fullName ?? p?.owner?.names?.[0]?.full ?? null;
  return typeof n === "string" && n.trim() ? n.trim() : null;
}

function nameTokens(name: string): Set<string> {
  return new Set(
    name
      .toLowerCase()
      .replace(/[^a-z\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3),
  );
}

/**
 * True only on a CLEAR mismatch: the record names an owner and shares no
 * name token with the client. Missing or partial data never flags.
 */
export function ownerNameMismatch(clientName: string | null | undefined, ownerName: string | null): boolean {
  if (!clientName || !ownerName) return false;
  const client = nameTokens(clientName);
  const owner = nameTokens(ownerName);
  if (!client.size || !owner.size) return false;
  for (const t of client) if (owner.has(t)) return false;
  return true;
}

/**
 * A recorded purchase: the latest sale in the property record that carries a
 * price and is not a financing document. Loan or refinance dates never count.
 */
export function recordedPurchaseDate(
  sale: { date?: string | null; amount?: number | null; docType?: string | null } | null,
): string | null {
  if (!sale?.date || Number.isNaN(Date.parse(sale.date))) return null;
  if (!(typeof sale.amount === "number" && sale.amount > 0)) return null;
  if (/refinanc|mortgage|deed of trust|lien/i.test(sale.docType ?? "")) return null;
  return sale.date;
}

/** Build the canonical snapshot for one cached property record. */
export function factsFromRecord(
  client: FactClientRow,
  row: any | null,
  /** Resolved market comparison rate, for the refi spread rule only. */
  benchmarkRate?: number | null,
): ClientFacts {
  const base = emptyClientFacts(client.id);
  if (!row) {
    return {
      ...base,
      ratePct: uploadedLoanRate(client),
      tenureYears: yearsSince(client.close_date),
      lastSaleDate: client.close_date ?? null,
    };
  }

  const avm = extractAvm(row.avm);
  const detail = extractDetail(row.detail);
  const tax = extractTax(row.tax);
  const sales = extractSales(row.sales);
  const mortgage = extractMortgage(row.mortgage);
  const permits = extractPermits(row.permits);
  const ribbon = computeEquityRibbon(
    avm,
    mortgage,
    sales,
    tax,
    client.state ?? null,
    benchmarkRate ?? null,
  );

  const lastSaleDate = sales?.lastSale?.date ?? client.close_date ?? null;
  const purchaseDateOnRecord = recordedPurchaseDate(sales?.lastSale ?? null);

  // If the record clearly names a different owner, the home may have been
  // sold since this person was added to the list. Keep the raw facts visible
  // but suppress equity claims until the association is verified.
  const recordOwner = ownerNameOnRecord(row);
  const mismatch = ownerNameMismatch(client.client_name, recordOwner);

  // Mortgage facts are only trusted when the same lien is the one the equity
  // read treats as current: not paid off, not "no active loan found".
  const lienUsable =
    Boolean(mortgage?.hasRecord) &&
    ribbon.lienStatus !== "likely_paid_off" &&
    !ribbon.equityInferredNoLien &&
    !ribbon.noMortgageOnRecord;
  const lienDate = lienUsable && mortgage?.originationDate && !Number.isNaN(Date.parse(mortgage.originationDate))
    ? mortgage.originationDate
    : null;
  const lienRate = lienUsable ? (mortgage?.interestRate ?? null) : null;

  return {
    clientId: client.id,
    value: ribbon.estimatedValue,
    valueSource: ribbon.valueSource,
    valueConfidence: ribbon.valueConfidence,
    valueMethodology: ribbon.valueMethodology,
    loanBalance: ribbon.loanBalanceEstimate,
    equityDollars: ribbon.equityDollars,
    equityPct: ribbon.equityPct,
    ltvPct: ribbon.equityPct != null ? Math.round((1 - ribbon.equityPct) * 1000) / 10 : null,
    ratePct: lienRate ?? uploadedLoanRate(client),
    rateFromRecord: lienRate != null,
    mortgageRecordedDate: lienDate,
    mortgageLoanType: lienUsable ? (mortgage?.loanType ?? null) : null,
    mortgageLenderName: lienUsable ? (mortgage?.lender ?? null) : null,
    mortgageOriginalAmount: lienUsable ? (mortgage?.loanAmount ?? null) : null,
    tenureYears: ribbon.tenureYears ?? yearsSince(lastSaleDate),
    lastSaleDate,
    purchaseDateOnRecord,
    lastSalePrice: sales?.lastSale?.amount ?? null,
    beds: detail?.beds ?? null,
    baths: detail?.baths ?? null,
    sqft: detail?.sqft ?? null,
    yearBuilt: detail?.yearBuilt ?? null,
    propertyType: detail?.propertyType ?? null,
    taxAmount: tax?.taxAmount ?? null,
    assessedTotal: tax?.assessedTotal ?? null,
    taxChangePct: taxChange(row.tax),
    permitCount: permits?.events?.length ?? 0,
    lastPermitDate: permits?.lastPermitDate ?? null,
    permitTotalValue: permits?.totalValue ?? null,
    ownerOccupied: ownerOccupied(row),
    equityActionable: mismatch ? false : ribbon.equityActionable,
    equityInferredNoLien: ribbon.equityInferredNoLien,
    suppressionReason: mismatch
      ? `Property records list a different owner (${recordOwner}) — verify this home still belongs to them before acting on value or equity.`
      : ribbon.equitySuppressionReason,
    ownerMismatch: mismatch,
    ownerNameOnRecord: recordOwner,
    freeAndClear: ribbon.noMortgageOnRecord,
    lienStatus: ribbon.lienStatus,
    multiLien: ribbon.multiLien,
    hasRecord: true,
  };
}

/**
 * Canonical facts for a set of clients, keyed by client id.
 * Batched reads of the cached record only — no provider calls, no cost.
 */
export async function clientFactsFor(
  _supabase: any,
  clients: FactClientRow[],
): Promise<Map<string, ClientFacts>> {
  const out = new Map<string, ClientFacts>();
  if (!clients.length) return out;

  const byFull = new Map<string, any>();
  const byLine = new Map<string, any>();
  const fullKeys = [...new Set(clients.map(fullKey))].filter(Boolean);
  const lineKeys = [...new Set(clients.map((c) => (c.address_line1 ?? "").trim()))].filter(Boolean);

  // Raw property records are read only through the server-controlled reader.
  // Callers have already authorized the caller against the client rows above.
  const { readPropertyIntelByNormalized, readPropertyIntelByLine1 } = await import(
    "@/lib/property-access.server"
  );
  // The two cached-record reads are independent, so they run together.
  const [fullRows, lineRows] = await Promise.all([
    readPropertyIntelByNormalized(INTEL_COLUMNS, fullKeys),
    readPropertyIntelByLine1(INTEL_COLUMNS, lineKeys),
  ]);
  for (const row of fullRows) {
    byFull.set(row.address_normalized, row);
  }
  for (const row of lineRows) {
    const k = normalizeAddress(row.address_line1 ?? "");
    if (k && !byLine.has(k)) byLine.set(k, row);
  }

  for (const c of clients) {
    const row = byFull.get(fullKey(c)) ?? byLine.get(normalizeAddress(c.address_line1 ?? "")) ?? null;
    out.set(c.id, factsFromRecord(c, row));
  }
  return out;
}

/** Canonical facts for a single client. */
export async function clientFactsForOne(
  supabase: any,
  client: FactClientRow,
): Promise<ClientFacts> {
  const map = await clientFactsFor(supabase, [client]);
  return map.get(client.id) ?? emptyClientFacts(client.id);
}
