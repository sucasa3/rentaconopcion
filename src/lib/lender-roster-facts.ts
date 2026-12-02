/**
 * Roster and client-search figures for a lender book — pure, no IO.
 *
 * The roster, the client search and the homeowner profile all show the same
 * gated facts (`readLenderBookFacts` → `deriveLenderFacts`). This module only
 * shapes them for a list: an unknown amount or age stays null and is never
 * turned into 0, a real 0 stays 0, and totals say how many rows they cover.
 */

export interface RosterFacts {
  valueCents: number | null;
  balanceCents: number | null;
  /** Null whenever the canonical snapshot withholds equity. */
  equityCents: number | null;
  ltvPct: number | null;
  ratePct: number | null;
  /** Mortgage age only — never time in the home. */
  loanAgeYears: number | null;
  /** Equity equals full value because no active loan was found: shown, never segmented on. */
  equityInferredNoLien: boolean;
}

export const UNKNOWN_ROSTER_FACTS: RosterFacts = {
  valueCents: null,
  balanceCents: null,
  equityCents: null,
  ltvPct: null,
  ratePct: null,
  loanAgeYears: null,
  equityInferredNoLien: false,
};

export type RosterSegment = "refi-ready" | "rate-and-term" | "cash-out" | "watchlist" | "unknown";

const CASH_OUT_EQUITY_CENTS = 75_000 * 100;

function payment(balanceCents: number, ratePct: number, termMonths: number): number {
  const p = balanceCents / 100;
  const r = ratePct / 100 / 12;
  return r <= 0 ? p / termMonths : (p * r) / (1 - Math.pow(1 + r, -termMonths));
}

/** Modeled monthly savings at the comparison rate; null when any input is unknown. */
export function monthlySavingsDollars(
  f: Pick<RosterFacts, "balanceCents" | "ratePct">,
  termMonths: number | null,
  benchmarkPct: number | null,
): number | null {
  if (f.balanceCents == null || f.ratePct == null || benchmarkPct == null) return null;
  const term = termMonths && termMonths > 0 ? termMonths : 360;
  return Math.max(
    0,
    Math.round(payment(f.balanceCents, f.ratePct, term) - payment(f.balanceCents, benchmarkPct, term)),
  );
}

/** Segment from known facts only: an unknown rate, age or equity never qualifies. */
export function rosterSegment(f: RosterFacts, benchmarkPct: number | null): RosterSegment {
  if (benchmarkPct == null) return "unknown";
  const seasoned = f.loanAgeYears != null && f.loanAgeYears >= 1;
  if (f.ratePct != null && seasoned && f.ratePct - benchmarkPct >= 1) return "refi-ready";
  if (f.ratePct != null && seasoned && f.ratePct - benchmarkPct >= 0.5) return "rate-and-term";
  if (!f.equityInferredNoLien && f.equityCents != null && f.equityCents >= CASH_OUT_EQUITY_CENTS)
    return "cash-out";
  return "watchlist";
}

/** The figure columns of one roster row. */
export function rosterFigures(
  facts: RosterFacts | null | undefined,
  termMonths: number | null,
  benchmarkPct: number | null,
) {
  const f = facts ?? UNKNOWN_ROSTER_FACTS;
  return {
    loan_balance_cents: f.balanceCents,
    estimated_value_cents: f.valueCents,
    equity_cents: f.equityCents,
    ltv_pct: f.ltvPct,
    rate_at_close: f.ratePct,
    loan_age_years: f.loanAgeYears,
    savings_per_month_dollars: monthlySavingsDollars(f, termMonths, benchmarkPct),
    segment: rosterSegment(f, benchmarkPct),
  };
}

export interface RosterSummaryRow {
  loan_at_close_cents: number | null;
  loan_balance_cents: number | null;
  equity_cents: number | null;
  rate_at_close: number | null;
  loan_age_years: number | null;
}

function sumKnown(values: (number | null)[]) {
  const known = values.filter((v): v is number => v != null);
  return { total: known.length ? known.reduce((s, v) => s + v, 0) : null, known: known.length };
}

/**
 * Book totals over the rows that have each figure. A total is null when no
 * row has it, and every total carries the number of rows it covers so a
 * partial figure is never presented as the whole book.
 */
export function rosterSummary(rows: RosterSummaryRow[]) {
  const loan = sumKnown(rows.map((r) => r.loan_at_close_cents));
  const balance = sumKnown(rows.map((r) => r.loan_balance_cents));
  const equity = sumKnown(rows.map((r) => r.equity_cents));
  const age = sumKnown(rows.map((r) => r.loan_age_years));

  // Weighted by the loan at close, else the estimated balance; a rate with no
  // amount to weight it by is left out rather than counted as zero.
  let weight = 0;
  let weighted = 0;
  let rateKnown = 0;
  for (const r of rows) {
    const w = r.loan_at_close_cents ?? r.loan_balance_cents;
    if (r.rate_at_close == null || w == null || w <= 0) continue;
    weight += w;
    weighted += r.rate_at_close * w;
    rateKnown++;
  }

  return {
    total: rows.length,
    total_loan_cents: loan.total,
    loan_known: loan.known,
    total_balance_cents: balance.total,
    balance_known: balance.known,
    total_equity_cents: equity.total,
    equity_known: equity.known,
    avg_rate: rateKnown ? Math.round((weighted / weight) * 100) / 100 : null,
    rate_known: rateKnown,
    avg_loan_age_years: age.total != null ? Math.round((age.total / age.known) * 10) / 10 : null,
    loan_age_known: age.known,
  };
}
