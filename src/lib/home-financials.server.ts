/**
 * The homeowner's one financial snapshot. The Home dashboard and SuCasa AI
 * both call this, so value, equity and balance can never be computed two ways.
 * Homeowner-only: lender and agent figures never come through here.
 */
import {
  computeEquityRibbon,
  type AvmSummary,
  type EquityRibbon,
  type MortgageSummary,
  type SalesSummary,
  type TaxSummary,
} from "@/lib/valuation.server";
import { homeValueFromResult, resolveHomeValue, type ResolvedHomeValue } from "@/lib/home-value";
import { resolveHomeownerDebt, type BalanceSource, type DebtRecord, type HomeownerDebt } from "@/lib/homeowner-balance";
import { homeownerCashOutIllustration } from "@/lib/homeowner-cash-out";
import { factFlag, factNumber, type HomeownerFacts } from "@/lib/homeowner-facts";

/**
 * known        equity = value − what is owed (reported, estimated or homeowner-confirmed)
 * paid_off     the homeowner confirmed there is no property debt
 * if_paid_off  a search found no active loan: shown as conditional, never as 100%
 * unknown      nothing reliable to subtract; the homeowner is invited to add it
 */
export type EquityState = "known" | "paid_off" | "if_paid_off" | "unknown";

export interface HomeownerMoney {
  /** the value on screen: the homeowner's own estimate when given, else the records estimate */
  value: number | null;
  valueSource: "homeowner" | "records" | null;
  recordsValue: number | null;
  equityState: EquityState;
  equity: number | null;
  equityPct: number | null;
  /** for `if_paid_off`: what equity would be with no property debt */
  conditionalEquity: number | null;
  balance: number | null;
  balanceSource: BalanceSource;
  debtRecord: DebtRecord;
  amortization: HomeownerDebt["amortization"];
  rate: number | null;
  rateSource: "homeowner" | "records" | null;
  /** Display-only 80% scenario, before costs; never lending eligibility. */
  cashOutIllustration: number | null;
  facts: HomeownerFacts;
  /** false when homeowner figures cannot be read or saved yet */
  factsAvailable: boolean;
}

export interface HomeownerFinancials {
  equity: EquityRibbon | null;
  /** canonical resolved value: every homeowner surface reads this */
  value: ResolvedHomeValue;
  money: HomeownerMoney;
}

export function homeownerFinancials(input: {
  avm: AvmSummary | null;
  mortgage: MortgageSummary | null;
  sales: SalesSummary | null;
  tax: TaxSummary | null;
  state: string | null;
  marketRatePct: number | null;
  facts?: HomeownerFacts | null;
  factsAvailable?: boolean;
  now?: Date;
}): HomeownerFinancials {
  const { avm, mortgage, sales, tax, state } = input;
  const now = input.now ?? new Date();
  const facts = input.facts ?? {};
  const ribbon =
    avm || mortgage || tax
      ? computeEquityRibbon(avm, mortgage, sales, tax, state, input.marketRatePct)
      : null;
  // The equity ribbon already ran the Value Engine (mortgage included), so the
  // displayed value reuses that exact result: never a second, mortgage-blind one.
  const records = ribbon
    ? homeValueFromResult(ribbon.valueResult)
    : resolveHomeValue({
        state,
        avm,
        tax,
        sales: sales?.lastSale
          ? { lastSalePrice: sales.lastSale.amount, lastSaleDate: sales.lastSale.date }
          : null,
      });

  const ownValue = factNumber(facts, "home_value") ?? null;
  const shown = ownValue ?? records.value;
  const saleTime = sales?.lastSale?.date ? new Date(sales.lastSale.date).getTime() : NaN;
  const paidOff = factFlag(facts, "paid_off");
  const propertyDebt = factNumber(facts, "property_debt");
  const debt = resolveHomeownerDebt({
    mortgage,
    ...(paidOff !== undefined ? { paidOff } : {}),
    ...(propertyDebt !== undefined ? { propertyDebt } : {}),
    value: shown ?? tax?.marketTotal ?? null,
    daysSinceSale: Number.isFinite(saleTime) ? (now.getTime() - saleTime) / 86_400_000 : null,
    now,
  });

  // A recorded balance is only subtracted from a value the existing rules trust;
  // the homeowner's own figures are theirs to combine with the value on screen.
  const trustedValue =
    ownValue != null ||
    (ribbon != null &&
      ribbon.equitySuppression !== "value_confidence_too_low" &&
      ribbon.equitySuppression !== "no_value" &&
      ribbon.equitySuppression !== "multi_lien_unclear");

  let equityState: EquityState = "unknown";
  let equity: number | null = null;
  let equityPct: number | null = null;
  let conditionalEquity: number | null = null;
  let balance: number | null = null;
  if (debt.source === "homeowner" && paidOff === true) {
    equityState = "paid_off";
    balance = 0;
    equity = shown != null ? Math.round(shown) : null;
    equityPct = shown != null ? 1 : null;
  } else if (debt.balance != null && shown != null && (debt.source === "homeowner" || trustedValue)) {
    equityState = "known";
    balance = debt.balance;
    equity = Math.round(shown - balance);
    equityPct = Math.max(0, Math.min(1, equity / shown));
  } else if (paidOff !== false && debt.record === "none_found" && debt.balance == null && shown != null) {
    equityState = "if_paid_off";
    conditionalEquity = Math.round(shown);
  }
  const balanceSource = balance != null ? debt.source : null;

  const ownRate = balance === 0 ? null : factNumber(facts, "mortgage_rate") ?? null;
  // A recorded rate is quoted only beside the equity built on the same loan.
  const recordRate = equityState === "known" && balance !== 0 && debt.record === "open" ? (mortgage?.interestRate ?? null) : null;

  const money: HomeownerMoney = {
    value: shown,
    valueSource: ownValue != null ? "homeowner" : records.value != null ? "records" : null,
    recordsValue: records.value,
    equityState,
    equity,
    equityPct,
    conditionalEquity,
    balance,
    balanceSource,
    debtRecord: debt.record,
    amortization: balanceSource === "amortized" ? debt.amortization : null,
    rate: ownRate ?? recordRate,
    rateSource: ownRate != null ? "homeowner" : recordRate != null ? "records" : null,
    cashOutIllustration: homeownerCashOutIllustration({ value: shown, balance, equityState }),
    facts,
    factsAvailable: input.factsAvailable ?? true,
  };

  const value: ResolvedHomeValue =
    ownValue != null
      ? { ...records, value: ownValue, source: null, label: "Your estimate", low: null, high: null, confidence: null, reason: "Estimate provided by the homeowner." }
      : records;

  // Every existing homeowner surface reads the ribbon, so it carries the same figures.
  const equityRibbon: EquityRibbon | null = ribbon
    ? {
        ...ribbon,
        estimatedValue: shown,
        loanBalanceEstimate: balance,
        equityDollars: equity,
        equityPct,
        cashOutHeadroom80:
          equityState === "known" && balance != null && shown != null && ribbon.equityActionable && ownValue == null
            ? Math.max(0, Math.round(shown * 0.8 - balance))
            : null,
        // Do not carry an old loan's sales signal across homeowner overrides.
        refiSignal: equityState !== "known" || balance === 0 || debt.source === "homeowner" || ownValue != null || ownRate != null
          ? null : ribbon.refiSignal,
        noMortgageOnRecord: equityState === "paid_off",
        equityInferredNoLien: false,
      }
    : null;

  return { equity: equityRibbon, value, money };
}

export interface AssistantFinancialFacts {
  cashOutIllustration: number | null;
  value: number | null;
  valueSource: HomeownerMoney["valueSource"];
  valueConfidence: string | null;
  equity: number | null;
  equityPct: number | null;
  equityState: EquityState;
  conditionalEquity: number | null;
  balance: number | null;
  balanceSource: BalanceSource;
  rate: number | null;
  rateSource: HomeownerMoney["rateSource"];
}

/**
 * The figures SuCasa AI may quote: exactly what the dashboard shows. A balance
 * is given only beside the equity built on it, so a withheld equity can never
 * be rebuilt by subtraction.
 */
export function assistantFinancialFacts(f: HomeownerFinancials): AssistantFinancialFacts {
  const m = f.money;
  const shown = m.equity != null;
  return {
    cashOutIllustration: m.cashOutIllustration,
    value: m.value,
    valueSource: m.valueSource,
    valueConfidence: m.valueSource === "records" ? (f.value.confidence ?? null) : null,
    equity: m.equity,
    equityPct: shown ? m.equityPct : null,
    equityState: m.equityState,
    conditionalEquity: m.conditionalEquity,
    balance: shown ? m.balance : null,
    balanceSource: shown ? m.balanceSource : null,
    rate: m.rateSource === "homeowner" || shown ? m.rate : null,
    rateSource: m.rateSource === "homeowner" || shown ? m.rateSource : null,
  };
}
