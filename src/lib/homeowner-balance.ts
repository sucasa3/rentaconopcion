import { hasRevolvingCredit, mortgageImpliedValue, type OpenLoanEstimate } from "./mortgage-position";

/**
 * What a homeowner still owes, for the homeowner's own screens only.
 *
 * A recorded loan amount is the ORIGINAL principal, never today's balance.
 * Order of trust: the homeowner's own figure, a reported current balance, a
 * scheduled-payment estimate for a plain fixed-rate loan, otherwise unknown.
 * Pure: no provider calls, no database access. Lender and agent figures do not
 * come through here.
 */

export interface RecordedLoan {
  hasRecord?: boolean | null;
  loanAmount?: number | null;
  originationDate?: string | null;
  firstPaymentDate?: string | null;
  interestRate?: number | null;
  loanType?: string | null;
  termYears?: number | null;
  termMonths?: number | null;
  openLienCount?: number | null;
  totalOpenLienBalance?: number | null;
  currentBalance?: number | null;
  ltv?: number | null;
  ltvSource?: "valuation" | null;
  lienStatus?: string | null;
  liens?: Array<(OpenLoanEstimate & { balance?: number | null }) | null> | null;
}

export type DebtRecord =
  /** a successful search found no active loan: NOT proof the home is paid off */
  | "none_found"
  | "open"
  /** a recorded figure that cannot be an ordinary home loan */
  | "unreliable"
  | "missing";

export type BalanceSource = "homeowner" | "reported" | "amortized" | null;

export interface HomeownerDebt {
  record: DebtRecord;
  balance: number | null;
  source: BalanceSource;
  /** the terms behind an estimated balance, so the screen can show its work */
  amortization: { principal: number; ratePct: number; termMonths: number; payments: number; originationDate: string } | null;
}

/** No ordinary home loan is this large; a bigger record is a commercial or blanket filing. */
export const MAX_RESIDENTIAL_LOAN = 5_000_000;

const NOT_AMORTIZING = /heloc|credit|equity line|revolv|interest.?only|\barm\b|adjust|variable|balloon|construction|reverse|commercial|blanket|modif|private|seller/i;
const PLAIN_LOAN = /conventional|\bcnv\b|\bfha\b|\bva\b|usda|fixed/i;

function pos(n: number | null | undefined): number | null {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;
}

/** Whole months between two dates (UTC), never negative. */
function wholeMonths(from: Date, to: Date): number {
  const months =
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    (to.getUTCMonth() - from.getUTCMonth()) -
    (to.getUTCDate() < from.getUTCDate() ? 1 : 0);
  return Math.max(0, months);
}

/**
 * Scheduled payments made so far. With a first payment date, that payment and
 * each monthly anniversary count; otherwise one payment per whole month since
 * the loan was recorded.
 */
export function scheduledPayments(originationDate: string, now: Date, firstPaymentDate?: string | null): number | null {
  const first = firstPaymentDate ? new Date(firstPaymentDate) : null;
  if (first && Number.isFinite(first.getTime())) {
    return now.getTime() < first.getTime() ? 0 : wholeMonths(first, now) + 1;
  }
  const start = new Date(originationDate);
  if (!Number.isFinite(start.getTime()) || start.getTime() > now.getTime()) return null;
  return wholeMonths(start, now);
}

/** Remaining principal on a fixed-rate, fully amortizing loan after `payments` scheduled payments. */
export function amortizedBalance(principal: number, annualRatePct: number, termMonths: number, payments: number): number {
  const n = Math.min(Math.max(0, payments), termMonths);
  const r = annualRatePct / 100 / 12;
  if (r === 0) return Math.round(principal * (1 - n / termMonths));
  const full = Math.pow(1 + r, termMonths);
  return Math.max(0, Math.round((principal * (full - Math.pow(1 + r, n))) / (full - 1)));
}

/** Terms complete and plain enough to estimate from; anything uncertain is left alone. */
function amortizable(m: RecordedLoan, now: Date): HomeownerDebt["amortization"] {
  const principal = pos(m.loanAmount);
  const ratePct = pos(m.interestRate);
  const termMonths = pos(m.termMonths) ?? (pos(m.termYears) != null ? (m.termYears as number) * 12 : null);
  const type = m.loanType ?? "";
  if (principal == null || ratePct == null || termMonths == null || !m.originationDate) return null;
  if (ratePct > 15 || termMonths < 120 || termMonths > 480) return null;
  if (!PLAIN_LOAN.test(type) || NOT_AMORTIZING.test(type)) return null;
  const payments = scheduledPayments(m.originationDate, now, m.firstPaymentDate);
  if (payments == null) return null;
  return { principal, ratePct, termMonths, payments, originationDate: m.originationDate };
}

export function resolveHomeownerDebt(input: {
  mortgage: RecordedLoan | null;
  /** homeowner confirmations; undefined means "not answered", 0 is a real zero */
  paidOff?: boolean;
  propertyDebt?: number;
  /** any value on hand, used only to spot a loan far larger than the home */
  value?: number | null;
  /** days since the last recorded sale; a new loan can take months to appear */
  daysSinceSale?: number | null;
  now?: Date;
}): HomeownerDebt {
  const now = input.now ?? new Date();
  const m = input.mortgage;
  const none = { balance: null, source: null, amortization: null } as const;

  const record = ((): DebtRecord => {
    if (!m) return "missing";
    const amounts = [m.loanAmount, m.totalOpenLienBalance, m.currentBalance, ...(m.liens ?? []).map((l) => l?.balance)]
      .map(pos)
      .filter((n): n is number => n != null);
    const largest = amounts.length ? Math.max(...amounts) : null;
    const value = pos(input.value);
    if (largest != null && (largest >= MAX_RESIDENTIAL_LOAN || (value != null && largest > value * 3))) return "unreliable";
    const open = (m.openLienCount ?? 0) > 0 || (m.liens ?? []).filter(Boolean).length > 0 || m.lienStatus === "confirmed_open";
    if (open) return "open";
    const searched = m.openLienCount === 0 || m.hasRecord === false || m.lienStatus === "likely_paid_off";
    const recentSale = input.daysSinceSale != null && input.daysSinceSale <= 120;
    return searched && !recentSale ? "none_found" : "missing";
  })();

  if (input.paidOff === true) return { record, balance: 0, source: "homeowner", amortization: null };
  if (typeof input.propertyDebt === "number" && Number.isFinite(input.propertyDebt) && input.propertyDebt >= 0) {
    return { record, balance: Math.round(input.propertyDebt), source: "homeowner", amortization: null };
  }
  if (!m || record !== "open" || hasRevolvingCredit(m.liens)) return { record, ...none };

  const reported = pos(m.totalOpenLienBalance) ?? pos(m.currentBalance);
  // Keep the same current open balance used for property-level LTV.
  // Amortizing the combined total on a single loan's terms changes the debt twice.
  if (reported != null && mortgageImpliedValue(m) != null) {
    return { record, balance: Math.round(reported), source: "reported", amortization: null };
  }
  const original = pos(m.loanAmount);
  const separateLiens = (m.openLienCount ?? 0) > 1 && (m.liens ?? []).some((l) => pos(l?.balance) != null);
  const terms = separateLiens ? null : amortizable(m, now);

  // A reported figure below the original principal is a real current balance.
  if (reported != null && original != null && reported < original * 0.995) {
    return { record, balance: Math.round(reported), source: "reported", amortization: null };
  }
  // Otherwise the recorded figure is the original principal: estimate from the
  // schedule when the terms allow it, and never show the original as owed today.
  if (terms) {
    return { record, balance: amortizedBalance(terms.principal, terms.ratePct, terms.termMonths, terms.payments), source: "amortized", amortization: terms };
  }
  // Separately reported lien balances (credit lines, second loans) stay as reported.
  if (separateLiens && reported != null) return { record, balance: Math.round(reported), source: "reported", amortization: null };
  return { record, ...none };
}
