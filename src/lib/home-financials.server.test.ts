import { describe, expect, it } from "vitest";
import { assistantFinancialFacts, homeownerFinancials } from "./home-financials.server";

const base = {
  avm: null,
  sales: { lastSale: { amount: 300_000, date: "2019-06-01" }, tenureYears: 7 },
  tax: null,
  mortgage: {
    hasRecord: true,
    loanAmount: 240_000,
    lender: "Bank",
    originationDate: "2019-06-01",
    interestRate: 3.5,
    loanType: "conventional",
    termYears: 30,
    termMonths: 360,
    openLienCount: 1,
    totalOpenLienBalance: 139_000,
    currentBalance: 139_000,
  },
  marketRatePct: 6.5,
} as never as Parameters<typeof homeownerFinancials>[0];

describe("homeowner financial snapshot", () => {
  it("gives SuCasa AI exactly the dashboard's value, equity and balance", () => {
    const dashboard = homeownerFinancials({ ...base, state: "GA" });
    const ai = assistantFinancialFacts(dashboard);
    expect(ai.value).toBe(dashboard.value.value);
    expect(ai.equity).toBe(dashboard.equity?.equityDollars ?? null);
    expect(ai.balance).toBe(ai.equity != null ? (dashboard.equity?.loanBalanceEstimate ?? null) : null);
  });

  it("never offers a balance when equity is withheld", () => {
    const f = homeownerFinancials({ ...base, state: "GA" });
    const withheld = { ...f, equity: f.equity ? { ...f.equity, equityDollars: null } : null };
    const ai = assistantFinancialFacts(withheld);
    expect([ai.equity, ai.equityPct, ai.balance]).toEqual([null, null, null]);
  });
});
