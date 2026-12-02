/**
 * Lender money and ownership facts for one homeowner — pure, no IO.
 *
 * The single place the lender workspace decides which value, balance, equity,
 * LTV, mortgage age and ownership tenure it may show, rank on and hand to the
 * brief generator. It follows the canonical snapshot's confidence rules: when
 * the snapshot withholds equity, nothing here rebuilds it.
 */
import type { ClientFacts } from "@/lib/client-facts";
import { hasScope, type LenderAccess } from "@/lib/lender-access";
import { centsFromCents, centsFromDollars, subtractCents, type Cents } from "@/lib/money";
import { estimatedValueCents, monthsBetween, remainingBalanceCents } from "@/lib/opportunities";

export interface LenderFactsClient {
  close_date: string | null;
  term_months: number | null;
  loan_amount_at_close_cents: number | null;
  rate_at_close: number | null;
}

export interface LenderFacts {
  value: Cents | null;
  valueSource: "property_record" | "loan_estimate";
  /** Confidence of the modeled value; null for a loan-derived estimate. */
  valueConfidence: "high" | "medium" | "low" | null;
  balance: Cents | null;
  /** Null whenever the canonical snapshot withholds equity. */
  equity: Cents | null;
  ltv: number | null;
  /** Why equity and LTV are not shown, when the snapshot withholds them. */
  equityWithheldReason: string | null;
  /** Age of the mortgage: uploaded close date, else the same active lien's recorded date. */
  loanAgeYears: number | null;
  /** Years owned, from a recorded purchase only. Never a loan or refinance date. */
  tenureYears: number | null;
  purchaseDate: string | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function deriveLenderFacts(
  c: LenderFactsClient,
  canonical: ClientFacts | null,
  access: LenderAccess,
  now: Date,
): LenderFacts {
  const months = monthsBetween(c.close_date, now);
  const term = c.term_months ?? 360;
  const hasRecord = Boolean(canonical?.hasRecord);

  // Saved property records are whole dollars; uploaded loan columns are cents.
  const recordValue = centsFromDollars(canonical?.value ?? null);
  const recordBalance = centsFromDollars(canonical?.loanBalance ?? null);

  const balance = hasScope(access, "mortgage")
    ? (recordBalance ??
      centsFromCents(
        remainingBalanceCents(c.loan_amount_at_close_cents, c.rate_at_close, term, months),
      ))
    : null;
  const value = hasScope(access, "valuation")
    ? (recordValue ?? centsFromCents(estimatedValueCents(c.loan_amount_at_close_cents, months)))
    : null;

  // With a property record, equity and LTV are the canonical figures or
  // nothing. A withheld figure (low value confidence, unclear liens, a
  // different recorded owner) is never rebuilt as value minus balance. The
  // loan-derived fallback only applies when there is no record at all.
  const withheld =
    hasRecord && !canonical?.equityInferredNoLien && !canonical?.equityActionable;
  const canonicalEquity = centsFromDollars(canonical?.equityDollars ?? null);
  const equity = !hasScope(access, "equity") || withheld
    ? null
    : hasRecord
      ? canonicalEquity
      : subtractCents(value, balance);
  const ltv =
    !hasScope(access, "mortgage") || !hasScope(access, "valuation") || withheld
      ? null
      : hasRecord
        ? (canonical?.ltvPct ?? null)
        : value && balance
          ? Math.round((balance / value) * 1000) / 10
          : null;
  const equityWithheldReason =
    withheld && hasScope(access, "equity")
      ? (canonical?.suppressionReason ??
        "Equity is not shown because the available value and loan information is not reliable enough.")
      : null;

  const uploadedLoanAge = c.close_date ? round1(months / 12) : null;
  const recordLoanAge =
    uploadedLoanAge == null && hasScope(access, "mortgage") && canonical?.mortgageRecordedDate
      ? round1(monthsBetween(canonical.mortgageRecordedDate, now) / 12)
      : null;

  // Ownership tenure needs a recorded purchase. A loan close date may be a
  // refinance, so it never stands in for the purchase date.
  const purchaseDate =
    hasScope(access, "property_snapshot") && !canonical?.ownerMismatch
      ? (canonical?.purchaseDateOnRecord ?? null)
      : null;
  const tenureYears = purchaseDate ? round1(monthsBetween(purchaseDate, now) / 12) : null;

  return {
    value,
    valueSource: recordValue != null ? "property_record" : "loan_estimate",
    valueConfidence: recordValue != null ? (canonical?.valueConfidence ?? null) : null,
    balance,
    equity,
    ltv,
    equityWithheldReason,
    loanAgeYears: uploadedLoanAge ?? recordLoanAge,
    tenureYears,
    purchaseDate,
  };
}
