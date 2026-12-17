/**
 * The homeowner's one financial snapshot. The Home dashboard and SuCasa AI
 * both call this, so value, equity and balance can never be computed two ways.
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

export interface HomeownerFinancials {
  equity: EquityRibbon | null;
  /** canonical resolved value: every homeowner surface reads this */
  value: ResolvedHomeValue;
}

export function homeownerFinancials(input: {
  avm: AvmSummary | null;
  mortgage: MortgageSummary | null;
  sales: SalesSummary | null;
  tax: TaxSummary | null;
  state: string | null;
  marketRatePct: number | null;
}): HomeownerFinancials {
  const { avm, mortgage, sales, tax, state } = input;
  const equity =
    avm || mortgage || tax
      ? computeEquityRibbon(avm, mortgage, sales, tax, state, input.marketRatePct)
      : null;
  // The equity ribbon already ran the Value Engine (mortgage included), so the
  // displayed value reuses that exact result: never a second, mortgage-blind one.
  const value = equity
    ? homeValueFromResult(equity.valueResult)
    : resolveHomeValue({
        state,
        avm,
        tax,
        sales: sales?.lastSale
          ? { lastSalePrice: sales.lastSale.amount, lastSaleDate: sales.lastSale.date }
          : null,
      });
  return { equity, value };
}

export interface AssistantFinancialFacts {
  value: number | null;
  valueConfidence: string | null;
  equity: number | null;
  equityPct: number | null;
  balance: number | null;
}

/**
 * The figures SuCasa AI may quote: exactly what the dashboard shows. A balance
 * is given only beside the equity built on it, so a withheld equity can never
 * be rebuilt by subtraction.
 */
export function assistantFinancialFacts(f: HomeownerFinancials): AssistantFinancialFacts {
  const equity = f.equity?.equityDollars ?? null;
  return {
    value: f.value.value,
    valueConfidence: f.value.confidence ?? null,
    equity,
    equityPct: equity != null ? (f.equity?.equityPct ?? null) : null,
    balance: equity != null ? (f.equity?.loanBalanceEstimate ?? null) : null,
  };
}
