import { describe, expect, it } from "vitest";
import { emptyClientFacts, type ClientFacts } from "@/lib/client-facts";
import { applyFilter, type CopilotClient } from "@/lib/copilot.server";
import { classifyLenderAccess } from "@/lib/lender-access";
import { deriveLenderFacts } from "@/lib/lender-facts";
import {
  monthlySavingsDollars,
  rosterFigures,
  rosterSegment,
  rosterSummary,
  UNKNOWN_ROSTER_FACTS,
  type RosterFacts,
} from "@/lib/lender-roster-facts";

const access = classifyLenderAccess({ relationshipBasis: "lender_upload" });
const NOW = new Date("2026-12-02T00:00:00Z");
const BENCHMARK = 6;

/** The profile's facts for one client, shaped the way the roster receives them. */
function profileFacts(canonical: ClientFacts | null, upload = { close_date: null, term_months: null, loan_amount_at_close_cents: null, rate_at_close: null } as Parameters<typeof deriveLenderFacts>[0]): RosterFacts {
  const m = deriveLenderFacts(upload, canonical, access, NOW);
  return {
    valueCents: m.value,
    balanceCents: m.balance,
    equityCents: m.equity,
    ltvPct: m.ltv,
    ratePct: canonical?.ratePct ?? null,
    loanAgeYears: m.loanAgeYears,
    equityInferredNoLien: Boolean(canonical?.equityInferredNoLien),
  };
}

/** Enriched record, no uploaded loan columns, low value confidence: equity withheld. */
const withheld: ClientFacts = {
  ...emptyClientFacts("c1"),
  hasRecord: true,
  value: 603_515,
  valueConfidence: "low",
  loanBalance: 533_603,
  equityDollars: null,
  ltvPct: null,
  equityActionable: false,
  ratePct: 6.58,
  rateFromRecord: true,
  mortgageRecordedDate: "2025-10-17",
  purchaseDateOnRecord: "2025-10-10",
};

describe("roster figures follow the profile's facts", () => {
  it("shows the profile's value, balance, rate and mortgage age, and keeps withheld equity and LTV unknown", () => {
    const row = rosterFigures(profileFacts(withheld), null, BENCHMARK);
    expect(row.estimated_value_cents).toBe(60_351_500);
    expect(row.loan_balance_cents).toBe(53_360_300);
    expect(row.rate_at_close).toBe(6.58);
    expect(row.loan_age_years).toBe(1.2);
    expect(row.equity_cents).toBeNull();
    expect(row.ltv_pct).toBeNull();
    // A withheld equity can never place someone in the cash-out segment.
    expect(row.segment).toBe("rate-and-term");
    expect(rosterSegment({ ...profileFacts(withheld), ratePct: null }, BENCHMARK)).toBe("watchlist");
  });

  it("keeps every figure unknown for a client with no facts, never 0", () => {
    for (const facts of [null, undefined, UNKNOWN_ROSTER_FACTS]) {
      const row = rosterFigures(facts, null, BENCHMARK);
      expect(row).toEqual({
        loan_balance_cents: null,
        estimated_value_cents: null,
        equity_cents: null,
        ltv_pct: null,
        rate_at_close: null,
        loan_age_years: null,
        savings_per_month_dollars: null,
        segment: "watchlist",
      });
    }
  });

  it("keeps a real zero distinct from unknown", () => {
    const zero: RosterFacts = { valueCents: 30_000_000, balanceCents: 30_000_000, equityCents: 0, ltvPct: 100, ratePct: 0, loanAgeYears: 0, equityInferredNoLien: false };
    const row = rosterFigures(zero, 360, BENCHMARK);
    expect(row.equity_cents).toBe(0);
    expect(row.loan_age_years).toBe(0);
    expect(row.rate_at_close).toBe(0);
    expect(row.savings_per_month_dollars).toBe(0);
    expect(monthlySavingsDollars({ balanceCents: 0, ratePct: 7 }, 360, BENCHMARK)).toBe(0);
    expect(monthlySavingsDollars({ balanceCents: null, ratePct: 7 }, 360, BENCHMARK)).toBeNull();
    expect(monthlySavingsDollars({ balanceCents: 30_000_000, ratePct: null }, 360, BENCHMARK)).toBeNull();
    expect(monthlySavingsDollars({ balanceCents: 30_000_000, ratePct: 7 }, 360, null)).toBeNull();
  });

  it("segments only on known facts", () => {
    const base: RosterFacts = { valueCents: 50_000_000, balanceCents: 30_000_000, equityCents: 20_000_000, ltvPct: 60, ratePct: 7.5, loanAgeYears: 3, equityInferredNoLien: false };
    expect(rosterSegment(base, BENCHMARK)).toBe("refi-ready");
    expect(rosterSegment({ ...base, loanAgeYears: null }, BENCHMARK)).toBe("cash-out");
    expect(rosterSegment({ ...base, ratePct: null, equityCents: null }, BENCHMARK)).toBe("watchlist");
    expect(rosterSegment({ ...base, ratePct: null, equityInferredNoLien: true }, BENCHMARK)).toBe("watchlist");
    expect(rosterSegment(base, null)).toBe("unknown");
  });
});

describe("book totals state their coverage", () => {
  const row = (o: Partial<Parameters<typeof rosterSummary>[0][number]>) => ({
    loan_at_close_cents: null, loan_balance_cents: null, equity_cents: null, rate_at_close: null, loan_age_years: null, ...o,
  });

  it("reports unknown, not 0, when no row has a figure", () => {
    const s = rosterSummary([row({}), row({})]);
    expect(s).toMatchObject({
      total: 2,
      total_loan_cents: null, loan_known: 0,
      total_balance_cents: null, balance_known: 0,
      total_equity_cents: null, equity_known: 0,
      avg_rate: null, rate_known: 0,
      avg_loan_age_years: null, loan_age_known: 0,
    });
  });

  it("sums only the rows that have a figure and counts a real zero as known", () => {
    const s = rosterSummary([
      row({ loan_at_close_cents: 30_000_000, loan_balance_cents: 28_000_000, equity_cents: 10_000_000, rate_at_close: 6, loan_age_years: 2 }),
      row({ loan_balance_cents: 10_000_000, equity_cents: 0, rate_at_close: 7, loan_age_years: 0 }),
      row({ loan_balance_cents: 53_360_300, rate_at_close: 6.58 }),
      row({}),
    ]);
    expect(s.total).toBe(4);
    expect(s.total_loan_cents).toBe(30_000_000);
    expect(s.loan_known).toBe(1);
    expect(s.total_balance_cents).toBe(91_360_300);
    expect(s.balance_known).toBe(3);
    expect(s.total_equity_cents).toBe(10_000_000);
    expect(s.equity_known).toBe(2);
    expect(s.rate_known).toBe(3);
    expect(s.avg_rate).toBeCloseTo((6 * 30_000_000 + 7 * 10_000_000 + 6.58 * 53_360_300) / 93_360_300, 2);
    expect(s.avg_loan_age_years).toBe(1);
    expect(s.loan_age_known).toBe(2);
  });
});

describe("client search treats unknown figures as unknown", () => {
  const client = (name: string, o: Partial<CopilotClient>): CopilotClient => ({
    id: name, portfolio_id: "b", name, email: null, phone: null, address: null, city: null, state: null, zip: null,
    rate: null, loan_cents: null, balance_cents: null, value_cents: null, equity_cents: null, savings_per_month: null,
    close_date: null, years_since_close: null, intent: null, intent_score: null, categories: [], last_contact_at: null, ...o,
  });
  const rows = [client("unknown", {}), client("zero", { equity_cents: 0, years_since_close: 0 }), client("rich", { equity_cents: 20_000_000, years_since_close: 6 })];
  const names = (f: Parameters<typeof applyFilter>[1]) => applyFilter(rows, f).map((r) => r.name);

  it("never matches an unknown figure to a numeric filter", () => {
    expect(names({ min_equity_dollars: 100_000 })).toEqual(["rich"]);
    expect(names({ max_equity_dollars: 50_000 })).toEqual(["zero"]);
    expect(names({ max_years_since_close: 1 })).toEqual(["zero"]);
    expect(names({ min_years_since_close: 5 })).toEqual(["rich"]);
  });

  it("sorts unknown equity after a real zero", () => {
    expect(names({ sort: "equity" })).toEqual(["rich", "zero", "unknown"]);
  });
});
