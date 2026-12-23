/**
 * ONE place that decides the current mortgage position of a property.
 *
 * BatchData cannot cleanly prove that a home is owned free and clear, so we
 * classify what the records actually support and nothing more:
 *
 *   confirmed_open   current open lien(s) are actually present
 *   likely_paid_off  no current open lien + a prior mortgage trail + no
 *                    recent-sale recording lag concern
 *   unconfirmed      insufficient evidence either way
 *
 * The same module also reconstructs the provider's internal valuation from a
 * current loan position. Pure, no IO — safe on the client.
 */

export type LienStatus = "confirmed_open" | "likely_paid_off" | "unconfirmed";

/** Mortgage recording can lag a sale; a conservative window for that lag. */
export const SALE_LAG_DAYS = 120;

function pos(n: number | null | undefined): number | null {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;
}

function daysSince(date: string | null | undefined, now: Date): number | null {
  if (!date) return null;
  const t = new Date(date).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, (now.getTime() - t) / 86_400_000);
}

export interface LienStatusInput {
  /** provider-reported count of CURRENT open liens */
  openLienCount?: number | null;
  /** current open liens only — never historical records */
  liens?: Array<unknown> | null;
  /** historical mortgage records: evidence of a payoff trail only */
  history?: Array<unknown> | null;
  /** most recent recorded sale, used only for the zero-lien lag guardrail */
  lastSaleDate?: string | null;
  now?: Date;
}

/**
 * Order matters: a genuine current open lien always wins. A recent sale can
 * only make a ZERO-lien record ambiguous — it never downgrades a real lien.
 */
export function classifyLienStatus(input: LienStatusInput): LienStatus {
  const now = input.now ?? new Date();
  const lienRows = (input.liens ?? []).filter(Boolean);
  const count = input.openLienCount ?? null;

  if ((count ?? 0) > 0 || lienRows.length > 0) return "confirmed_open";

  // From here on there are no current open liens on record.
  const saleAge = daysSince(input.lastSaleDate, now);
  if (saleAge != null && saleAge <= SALE_LAG_DAYS) return "unconfirmed";

  const hasTrail = (input.history ?? []).filter(Boolean).length > 0;
  if (count === 0 && hasTrail) return "likely_paid_off";

  return "unconfirmed";
}

/** LTV may arrive as a percentage (20) or a fraction (0.20). */
export function ltvFraction(ltv: number | null | undefined): number | null {
  const v = pos(ltv ?? null);
  if (v == null) return null;
  const f = v > 1.5 ? v / 100 : v;
  if (f < 0.05 || f > 1.25) return null;
  return f;
}

export interface OpenLoanEstimate {
  currentEstimatedBalance?: number | null;
  /** BatchData mortgage rows express ratios in percentage points. */
  ltv?: number | null;
  loanType?: string | null;
}

export function hasRevolvingCredit(loans?: ReadonlyArray<OpenLoanEstimate | null> | null) {
  return loans?.some((l) => /revolv|credit line|line of credit|heloc/i.test(l?.loanType ?? "")) ?? false;
}

export interface MortgageImpliedInput {
  openLienCount?: number | null;
  currentBalance?: number | null;
  ltv?: number | null;
  ltvSource?: "valuation" | null;
  totalOpenLienBalance?: number | null;
  liens?: ReadonlyArray<OpenLoanEstimate | null> | null;
}

/**
 * Prefer the property ratio. Otherwise reconcile the individual current
 * balances with the total and require all loans to imply the same value.
 * Older cache entries with a merged LTV cannot establish its provenance.
 */
export function reconstructMortgageValue(input: MortgageImpliedInput) {
  const count = input.openLienCount;
  const total = pos(input.totalOpenLienBalance);
  if (count == null || !Number.isInteger(count) || count < 1 || total == null) return null;
  if (input.ltvSource === "valuation") {
    const fraction = ltvFraction(input.ltv);
    return fraction == null ? null : {
      value: Math.round(total / fraction), fraction, source: "valuation" as const,
    };
  }

  const loans = input.liens;
  if (input.ltv != null || !loans || loans.length !== count) return null;
  if (count === 1) {
    const balance = pos(loans[0]?.currentEstimatedBalance);
    const percent = pos(loans[0]?.ltv);
    // Mortgage rows use percentage points. Never interpret 0.8% as 80%.
    if (balance == null || Math.abs(balance - total) > 1) return null;
    if (percent == null || percent < 5 || percent > 125) return null;
    const fraction = percent / 100;
    return { value: Math.round(balance / fraction), fraction, source: "single_loan" as const };
  }

  let sum = 0;
  let percent = 0;
  const pairs = new Map<number, number>();
  for (const loan of loans) {
    const balance = pos(loan?.currentEstimatedBalance);
    const rate = pos(loan?.ltv);
    // A repeated ratio could be the same combined LTV copied to several loans.
    if (balance == null || rate == null || pairs.has(rate)) return null;
    pairs.set(rate, balance);
    sum += balance;
    percent += rate;
  }
  if (Math.abs(sum - total) > 0.01 || percent < 5 || percent > 125) return null;
  const fraction = percent / 100;
  const implied = total / fraction;
  for (const [rate, balance] of pairs) {
    const expectedPct = 100 * balance / implied;
    // Allow half a tenth of a percentage point for rounding, capped at 1%
    // relative disagreement so even small secondary loans must agree.
    if (Math.abs(expectedPct - rate) > Math.min(0.05, expectedPct * 0.01) + 1e-9) return null;
  }
  return { value: Math.round(implied), fraction, source: "matched_loans" as const };
}

export function mortgageImpliedValue(input: MortgageImpliedInput): number | null {
  return reconstructMortgageValue(input)?.value ?? null;
}
