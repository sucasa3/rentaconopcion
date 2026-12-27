import { describe, expect, it } from "vitest";
import { assistantFinancialFacts, homeownerFinancials } from "./home-financials.server";
import type { HomeownerFacts } from "./homeowner-facts";

type Input = Parameters<typeof homeownerFinancials>[0];
const NOW = new Date("2026-12-18T04:00:00Z");
const fact = (value: number | boolean) => ({ value, confirmedAt: "2026-12-18T00:00:00Z" });

// The three homes exactly as their records are saved today.
const ARBOR = {
  avm: null,
  mortgage: { ltv: null, liens: [], lender: null, history: [], loanType: null, hasRecord: false, termYears: null, lienStatus: "unconfirmed", loanAmount: null, termMonths: null, interestRate: null, openLienCount: 0, currentBalance: null, originationDate: null, totalOpenLienBalance: null },
  sales: { lastSale: { date: "2011-07-27T00:00:00.000Z", amount: 200_000, docType: null }, priorSales: [], tenureYears: 15 },
  tax: { taxYear: 2025, taxAmount: 6112, marketTotal: 585_000, assessedTotal: 234_000 },
  state: "GA",
  marketRatePct: 6.5,
  now: NOW,
} as never as Input;
const GUNSTOCK = {
  avm: { estimate: 516_914, low: 498_224, high: 535_604, confidence: 96, asOf: "2026-07-14" },
  mortgage: { ltv: 20.4, liens: [{ lender: "HOMESTAR FINANCIAL", balance: null, position: 1 }, { lender: "HOMESTAR FINANCIAL", balance: null, position: 2 }], lender: "HOMESTAR FINANCIAL", history: [], loanType: "New Conventional", hasRecord: true, termYears: 30, lienStatus: "confirmed_open", loanAmount: 139_000, termMonths: 360, interestRate: 3.41, openLienCount: 2, currentBalance: 139_000, originationDate: "2016-09-15T00:00:00.000Z", totalOpenLienBalance: 139_000 },
  sales: { lastSale: { date: "2016-08-26T00:00:00.000Z", amount: 242_500, docType: null }, priorSales: [], tenureYears: 10 },
  tax: { taxYear: 2025, taxAmount: 4978.98, marketTotal: 437_800, assessedTotal: 175_120 },
  state: "GA",
  marketRatePct: 6.5,
  now: NOW,
} as never as Input;
const CHESTNUT = {
  avm: null,
  mortgage: { ltv: 221_975, liens: [{ lender: "BANK OF AMERICA NA", balance: 550_627_179, position: 1 }], lender: "BANK OF AMERICA NA", history: [], loanType: "New Conventional", hasRecord: true, termYears: 5, lienStatus: "confirmed_open", loanAmount: 550_627_179, termMonths: 60, interestRate: 6.86, openLienCount: 1, currentBalance: 550_627_179, originationDate: "2024-08-13T00:00:00.000Z", totalOpenLienBalance: 550_627_179 },
  sales: { lastSale: { date: "2024-08-08T00:00:00.000Z", amount: 10_770, docType: null }, priorSales: [], tenureYears: 2 },
  tax: { taxYear: 2026, taxAmount: 2048.36, marketTotal: 170_000, assessedTotal: 68_000 },
  state: "GA",
  marketRatePct: 6.5,
  now: NOW,
} as never as Input;
const withFacts = (base: Input, facts: HomeownerFacts): Input => ({ ...base, facts });

describe("homeowner financial snapshot", () => {
  it("1010 Arbor Creek: no active loan found is conditional equity, never 100%", () => {
    const f = homeownerFinancials(ARBOR);
    expect(f.money.value).toBe(629_032);
    expect(f.money).toMatchObject({ equityState: "if_paid_off", equity: null, equityPct: null, conditionalEquity: 629_032, debtRecord: "none_found" });
    expect(f.equity?.equityDollars).toBeNull();
    expect(f.equity?.noMortgageOnRecord).toBe(false);
  });

  it("1010 Arbor Creek: confirmed paid off shows full equity at 100%", () => {
    const f = homeownerFinancials(withFacts(ARBOR, { paid_off: fact(true) }));
    expect(f.money).toMatchObject({ equityState: "paid_off", equity: 629_032, equityPct: 1, balance: 0, balanceSource: "homeowner" });
  });

  it("1010 Arbor Creek: $300,000 of property debt gives $329,032 of equity", () => {
    const f = homeownerFinancials(withFacts(ARBOR, { property_debt: fact(300_000) }));
    expect(f.money).toMatchObject({ equityState: "known", equity: 329_032, balance: 300_000, balanceSource: "homeowner" });
    expect(Math.round((f.money.equityPct ?? 0) * 100)).toBe(52);
  });

  it("a homeowner's own value is shown as theirs and kept apart from the records value", () => {
    const f = homeownerFinancials(withFacts(ARBOR, { home_value: fact(700_000), property_debt: fact(300_000) }));
    expect(f.money).toMatchObject({ value: 700_000, valueSource: "homeowner", recordsValue: 629_032, equity: 400_000 });
    expect(f.value.value).toBe(700_000);
  });

  it("2138 Gunstock: equity uses the amortized balance, and SuCasa AI gets the same figures", () => {
    const f = homeownerFinancials(GUNSTOCK);
    expect(f.money.balanceSource).toBe("amortized");
    expect(Math.abs((f.money.balance ?? 0) - 106_337)).toBeLessThan(25);
    expect(f.money.amortization).toMatchObject({ principal: 139_000, ratePct: 3.41, termMonths: 360, payments: 123 });
    expect(f.money.equity).toBe((f.money.value as number) - (f.money.balance as number));
    expect(f.equity?.equityDollars).toBe(f.money.equity);
    expect(f.equity?.loanBalanceEstimate).toBe(f.money.balance);
    const ai = assistantFinancialFacts(f);
    expect([ai.value, ai.equity, ai.balance, ai.balanceSource, ai.rate]).toEqual([f.money.value, f.money.equity, f.money.balance, "amortized", 3.41]);
  });

  it("2274 Chestnut: the $550 million filing is left out; no equity, no paid-off assumption", () => {
    const f = homeownerFinancials(CHESTNUT);
    expect(f.money).toMatchObject({ equityState: "unknown", equity: null, conditionalEquity: null, balance: null, debtRecord: "unreliable" });
    const ai = assistantFinancialFacts(f);
    expect([ai.equity, ai.equityPct, ai.balance, ai.rate, ai.conditionalEquity]).toEqual([null, null, null, null, null]);
  });

  it("never offers a balance or recorded rate when equity is withheld", () => {
    // A recorded loan against a value the existing rules do not trust enough.
    const f = homeownerFinancials({ ...GUNSTOCK, avm: null, tax: null, sales: { lastSale: { date: "2016-08-26", amount: 242_500 }, priorSales: [], tenureYears: 10 } } as never as Input);
    const ai = assistantFinancialFacts(f);
    if (f.money.equity == null) expect([ai.equity, ai.equityPct, ai.balance, ai.rate]).toEqual([null, null, null, null]);
    else expect(ai.balance).toBe(f.money.balance);
  });
});


describe("homeowner financial consistency", () => {
  it("paid-off assessor value produces a display-only 80% scenario", () => {
    const f = homeownerFinancials(withFacts(ARBOR, { paid_off: fact(true) }));
    expect(f.money.cashOutIllustration).toBe(Math.round(f.money.value! * .8));
    expect(assistantFinancialFacts(f).cashOutIllustration).toBe(f.money.cashOutIllustration);
    expect(f.equity?.cashOutHeadroom80).toBeNull(); // never upgrades lending eligibility
    expect(f.equity?.refiSignal).toBeNull();
  });
  it("no loan found is not a paid-off confirmation or borrowing estimate", () => {
    const f = homeownerFinancials(ARBOR);
    expect(f.money.cashOutIllustration).toBeNull();
    expect(assistantFinancialFacts(f).cashOutIllustration).toBeNull();
  });
  it("uses homeowner estimates without misrepresenting them as provider values", () => {
    const f = homeownerFinancials(withFacts(ARBOR, {home_value:fact(608817), paid_off:fact(true)}));
    expect(f.money.cashOutIllustration).toBe(487054);
    expect(f.money.valueSource).toBe("homeowner");
    expect(f.equity?.equityActionable).toBe(false);
  });
  it("subtracts confirmed debt and floors a negative illustration at zero", () => {
    for (const balance of [0,300000,700000]) {
      const f=homeownerFinancials(withFacts(ARBOR,{home_value:fact(608817),property_debt:fact(balance)}));
      expect(f.money.cashOutIllustration).toBe(Math.max(0,Math.round(608817*.8-balance)));
    }
  });
  it("paid-off confirmations suppress stale mortgage rates and refi signals", () => {
    const f=homeownerFinancials(withFacts(GUNSTOCK,{paid_off:fact(true),mortgage_rate:fact(9)}));
    expect(f.money.balance).toBe(0);
    expect(f.money.rate).toBeNull();
    expect(f.equity?.refiSignal).toBeNull();
    expect(assistantFinancialFacts(f).rate).toBeNull();
  });
  it("a confirmed zero debt has no active mortgage interest rate", () => {
    const f=homeownerFinancials(withFacts(GUNSTOCK,{property_debt:fact(0)}));
    expect(f.money.rate).toBeNull();
    expect(f.equity?.refiSignal).toBeNull();
  });
  it("homeowner-only figures work even when there is no provider ribbon", () => {
    const f=homeownerFinancials({avm:null,mortgage:null,sales:null,tax:null,state:"GA",marketRatePct:null,facts:{home_value:fact(608817),paid_off:fact(true)}});
    expect(f.equity).toBeNull();
    expect(f.money.cashOutIllustration).toBe(487054);
    expect(f.money.balance).toBe(0);
  });
  it("without a value, a paid-off answer does not invent borrowing capacity", () => {
    const f=homeownerFinancials({avm:null,mortgage:null,sales:null,tax:null,state:"GA",marketRatePct:null,facts:{paid_off:fact(true)}});
    expect(f.money.cashOutIllustration).toBeNull();
    expect(f.money.balance).toBe(0);
  });
});

it("does not contradict a homeowner who says the home is not paid off", () => {
  const f=homeownerFinancials(withFacts(ARBOR,{paid_off:fact(false)}));
  expect(f.money.equityState).toBe("unknown");
  expect(f.money.conditionalEquity).toBeNull();
  expect(f.money.cashOutIllustration).toBeNull();
});
