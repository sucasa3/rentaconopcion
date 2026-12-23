import { describe, expect, it } from "vitest";

import { normalizeBatchdataProperty } from "./batchdata-normalize";
import { batchdataToSummaries } from "./batchdata-summaries";
import { homeownerFinancials, assistantFinancialFacts } from "./home-financials.server";
import { extractMortgage } from "./valuation.server";
import { estimateHomeValue, isOfferGrade } from "./value-engine";

const NOW = new Date("2026-09-06T00:00:00Z");

describe("value engine", () => {
  it("prefers a provider estimate when present", () => {
    const r = estimateHomeValue({
      state: "GA",
      avm: { estimate: 400_000, asOf: "2026-08-01" },
      tax: { marketTotal: 372_000, taxYear: 2025 },
      now: NOW,
    });
    expect(r.kind).toBe("provider_avm");
    expect(r.value).toBe(400_000);
    expect(r.corroborated).toBe(true);
    expect(r.confidence).toBe("high");
  });

  it("reconstructs value from a single lien and reported loan-to-value", () => {
    // Assessor grossed up by PA's 0.8 ratio (275,000 / 0.8 = 343,750) agrees
    // with the lien-implied 344,239, so the estimate stays offer-grade.
    const r = estimateHomeValue({
      state: "PA",
      tax: { marketTotal: 275_000, taxYear: 2025 },
      mortgage: { openLienCount: 1, totalOpenLienBalance: 241_656, ltv: 70.2, ltvSource: "valuation" },
      now: NOW,
    });
    expect(r.kind).toBe("mortgage_implied");
    expect(r.value).toBe(344_239);
    expect(isOfferGrade(r)).toBe(true);
  });

  it("drops to review-only when the assessor sharply contradicts the lien-implied value", () => {
    const r = estimateHomeValue({
      state: "PA",
      tax: { marketTotal: 375_500, taxYear: 2025 },
      mortgage: { openLienCount: 1, totalOpenLienBalance: 241_656, ltv: 70.2, ltvSource: "valuation" },
      now: NOW,
    });
    expect(r.kind).toBe("mortgage_implied");
    expect(r.confidence).toBe("low");
    expect(isOfferGrade(r)).toBe(false);
  });

  it("rejects legacy multi-lien ratios with unknown source", () => {
    const r = estimateHomeValue({
      state: "GA",
      tax: { marketTotal: 300_000 },
      mortgage: { openLienCount: 2, totalOpenLienBalance: 200_000, ltv: 0.6 },
      now: NOW,
    });
    expect(r.kind).toBe("assessor");
    expect(r.candidates.some((c) => c.kind === "mortgage_implied")).toBe(false);
  });

  it("treats a recent sale as the market answer", () => {
    const r = estimateHomeValue({
      state: "FL",
      sales: { lastSalePrice: 3_000_000, lastSaleDate: "2026-03-06" },
      tax: { marketTotal: 2_916_590, taxYear: 2025 },
      now: NOW,
    });
    expect(r.kind).toBe("recent_sale");
    expect(r.value).toBeGreaterThan(3_000_000);
  });

  it("ages an old sale forward with low confidence only", () => {
    const r = estimateHomeValue({
      state: "OH",
      sales: { lastSalePrice: 100_000, lastSaleDate: "2010-01-01" },
      now: NOW,
    });
    expect(r.kind).toBe("aged_sale");
    expect(r.confidence).toBe("low");
    expect(isOfferGrade(r)).toBe(false);
  });

  it("returns nothing rather than guessing with no data", () => {
    const r = estimateHomeValue({ now: NOW });
    expect(r.value).toBeNull();
    expect(r.confidence).toBeNull();
  });
});

describe("BatchData property LTV", () => {
  function snapshot(ltv: number | null, count = 2) {
    const property = {
      valuation: { ltv },
      openLien: {
        totalOpenLienCount: count,
        totalOpenLienBalance: 219_000,
        mortgages: [
          { loanAmount: 240_000, currentEstimatedBalance: 189_000, ltv: 79 },
          { loanAmount: 35_000, currentEstimatedBalance: 30_000, ltv: 9 },
        ].slice(0, count),
      },
    };
    const normalized = normalizeBatchdataProperty({ results: { properties: [property] } })!;
    return extractMortgage(batchdataToSummaries(normalized).mortgage);
  }

  it("uses the combined balance and property ratio across both homeowner surfaces", () => {
    const mortgage = snapshot(20);
    expect(mortgage.liens?.[0]).toMatchObject({ currentEstimatedBalance: 189_000, ltv: 79 });
    const result = homeownerFinancials({
      mortgage, state: "GA", marketRatePct: 6.5, now: NOW, tax: null, sales: null, avm: null,
    });
    expect(result.money).toMatchObject({ value: 1_095_000, balance: 219_000, equity: 876_000 });
    expect(assistantFinancialFacts(result)).toMatchObject({ value: 1_095_000, equity: 876_000 });
  });

  it("rejects an unmarked top-level ratio even on a single mortgage", () => {
    for (const count of [1, 2]) {
      const mortgage = snapshot(null, count);
      expect(mortgage.ltv).toBeNull();
      expect(estimateHomeValue({ mortgage: { ...mortgage, ltv: 20 } }).value).toBeNull();
    }
  });

  it("requires the total, a current lien and a usable ratio", () => {
    const mortgage = snapshot(20);
    for (const patch of [{ totalOpenLienBalance: null }, { openLienCount: 0 }, { ltv: 0 }, { ltv: 200 }]) {
      expect(estimateHomeValue({ mortgage: { ...mortgage, ...patch } }).value).toBeNull();
    }
  });

  it("handles a fractional LTV and keeps the provider AVM when present", () => {
    const mortgage = snapshot(0.20, 1);
    expect(estimateHomeValue({ mortgage }).value).toBe(1_095_000);
    const r = estimateHomeValue({ mortgage, avm: { estimate: 1_100_000 } });
    expect(r.value).toBe(1_100_000);
    expect(r.corroborated).toBe(false);
  });

  it("withholds equity on conflicting property and mortgage evidence", () => {
    const result = homeownerFinancials({
      mortgage: snapshot(20), state: "GA", marketRatePct: 6.5, now: NOW,
      tax: { marketTotal: 500_000, assessedTotal: 200_000, taxAmount: null, taxYear: 2025 },
      sales: null, avm: null,
    });
    expect(result.value.confidence).toBe("low");
    expect(result.money.equity).toBeNull();
  });
});

describe("consistent loan-level ratios without valuation data", () => {
  function readLoanPair() {
    const property = {
      openLien: {
        totalOpenLienCount: 2, totalOpenLienBalance: 344_000,
        mortgages: [
          { loanType: "Credit Line (Revolving)", currentEstimatedBalance: 127_100, ltv: 25.4 },
          { loanType: "New Conventional", loanAmount: 270_000, currentEstimatedBalance: 216_900, ltv: 43.4 },
        ],
      },
    };
    const n = normalizeBatchdataProperty({ results: { properties: [property] } })!;
    return extractMortgage(batchdataToSummaries(n).mortgage);
  }

  it("uses the loan pairs for value but waits for confirmed credit-line debt for equity", () => {
    const input = { mortgage: readLoanPair(), state: "GA", marketRatePct: null, tax: null, sales: null, avm: null };
    const f = homeownerFinancials(input);
    expect(f.money).toMatchObject({ value: 500_000, balance: null, equity: null });
    expect(f.equity?.equityActionable).toBe(false);
    expect(assistantFinancialFacts(f)).toMatchObject({ value: 500_000, equity: null, balance: null });
    const confirmed = homeownerFinancials({ ...input,
      facts: { property_debt: { value: 300_000, confirmedAt: NOW.toISOString() } },
    });
    expect(confirmed.money.equity).toBe(200_000);
  });

  it("rejects missing pairs, conflicting ratios, duplicate LTV and unreconciled totals", () => {
    const mortgage = readLoanPair();
    const [first, second] = mortgage.liens!;
    for (const patch of [
      { liens: [first] }, { totalOpenLienBalance: 350_000 },
      { liens: [first, { ...second, currentEstimatedBalance: null }] },
      { liens: [first, { ...second, ltv: null }] },
      { liens: [first, { ...second, ltv: 66.76 }] },
      { liens: [first, { ...second, ltv: first.ltv }] },
      { ltv: 43.4 },
    ]) {
      expect(estimateHomeValue({ mortgage: { ...mortgage, ...patch } }).value).toBeNull();
    }
  });
});

describe("one current loan with no valuation object", () => {
  function single(balance: number | null = 219_000, ltv: number | null = 20) {
    const property = {
      openLien: {
        totalOpenLienCount: 1, totalOpenLienBalance: 219_000,
        mortgages: [{ loanAmount: 310_000, currentEstimatedBalance: balance, ltv }],
      },
    };
    const n = normalizeBatchdataProperty({ results: { properties: [property] } })!;
    return extractMortgage(batchdataToSummaries(n).mortgage);
  }

  it("reconstructs the single-loan estimate and keeps AI aligned with the dashboard", () => {
    const f = homeownerFinancials({
      mortgage: single(), tax: null, avm: null, sales: null, marketRatePct: null, state: "GA", now: NOW,
    });
    expect(f.value).toMatchObject({ source: "mortgage", confidence: "medium", value: 1_095_000 });
    expect(f.money).toMatchObject({ balance: 219_000, equity: 876_000 });
    expect(assistantFinancialFacts(f)).toMatchObject({ value: 1_095_000, equity: 876_000 });
  });

  it("uses the individual balance and permits at most one dollar of rounding", () => {
    expect(estimateHomeValue({ mortgage: single(218_999) }).value).toBe(1_094_995);
    for (const balance of [null, 0, 219_002, 218_998]) {
      expect(estimateHomeValue({ mortgage: single(balance) }).value).toBeNull();
    }
  });

  it("enforces percentage point boundaries without guessing the units", () => {
    for (const rate of [null, 0, 0.8, 1.96, 3.16, 4.99, 125.01]) {
      expect(estimateHomeValue({ mortgage: single(219_000, rate) }).value).toBeNull();
    }
    for (const rate of [5, 125]) {
      expect(estimateHomeValue({ mortgage: single(219_000, rate) }).kind).toBe("mortgage_implied");
    }
  });

  it("prefers a sourced property LTV and refuses an ambiguous legacy ratio", () => {
    const mortgage = single();
    expect(estimateHomeValue({ mortgage: { ...mortgage, ltvSource: "valuation", ltv: 50 } }).value).toBe(438_000);
    expect(estimateHomeValue({ mortgage: { ...mortgage, ltv: 50 } }).value).toBeNull();
    expect(estimateHomeValue({ mortgage: { ...mortgage, openLienCount: 2 } }).value).toBeNull();
  });
});
