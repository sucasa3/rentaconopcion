import { describe, expect, it } from "vitest";
import { emptyClientFacts, type ClientFacts } from "@/lib/client-facts";
import { factsFromRecord, recordedPurchaseDate } from "@/lib/client-facts.server";
import { checkClaimSupport, classifyLenderAccess, REVIEW_TYPES } from "@/lib/lender-access";
import { openerFor } from "@/lib/lender-daily";
import { deriveLenderFacts } from "@/lib/lender-facts";
import {
  buildBriefFacts,
  deterministicBrief,
  generateReviewBrief,
  type BriefPerson,
} from "@/lib/lender-review-brief";
import { buildReviews } from "@/lib/lender-workspace.server";
import { parseBrief, REVIEW_BRIEF_VERSION } from "@/lib/review-brief-format";

const access = classifyLenderAccess({ relationshipBasis: "lender_upload" });
const NOW = new Date("2026-12-02T00:00:00Z");
const noLoan = { close_date: null, term_months: null, loan_amount_at_close_cents: null, rate_at_close: null };

function canonical(over: Partial<ClientFacts>): ClientFacts {
  return { ...emptyClientFacts("c1"), hasRecord: true, ...over };
}

/** Low value confidence: the canonical snapshot withholds equity and LTV. */
const lowConfidence = canonical({
  value: 603_515,
  valueConfidence: "low",
  loanBalance: 533_603,
  equityDollars: null,
  equityPct: null,
  ltvPct: null,
  equityActionable: false,
  suppressionReason: "Value sources disagree, so equity is not shown.",
  mortgageRecordedDate: "2025-10-17",
  purchaseDateOnRecord: "2025-10-10",
});

function reviewsFor(c: Parameters<typeof deriveLenderFacts>[0], facts: ClientFacts | null) {
  const m = deriveLenderFacts(c, facts, access, NOW);
  const reviews = buildReviews({
    clientId: "c1",
    legacy: [],
    facts: {
      estimated_value: m.value,
      estimated_mortgage_balance: m.balance,
      estimated_equity: m.equity,
      estimated_ltv: m.ltv,
      loan_age: m.loanAgeYears,
      tenure_years: m.tenureYears,
    },
    value: m.value,
    equity: m.equity,
    ltv: m.ltv,
    historicalComparison: false,
    loanAgeYears: m.loanAgeYears,
    tenureYears: m.tenureYears,
    engagementLine: null,
    askedToConnect: false,
    worked: false,
    daysSinceContact: null,
  });
  return { m, reviews };
}

function person(m: ReturnType<typeof deriveLenderFacts>, reviews: BriefPerson["reviews"]): BriefPerson {
  return {
    name: "Sample Homeowner",
    address: "1 Sample St, Town, GA",
    estimatedValueCents: m.value,
    valueSource: m.valueSource,
    valueConfidence: m.valueConfidence,
    estimatedBalanceCents: m.balance,
    estimatedEquityCents: m.equity,
    estimatedLtvPct: m.ltv,
    equityWithheldReason: m.equityWithheldReason,
    loanAgeYears: m.loanAgeYears,
    tenureYears: m.tenureYears,
    purchaseDateOnRecord: m.purchaseDate,
    engagementLine: null,
    askedToConnect: false,
    channels: ["call"],
    reviews,
  };
}

describe("low-confidence equity stays suppressed", () => {
  it("is not rebuilt as value minus balance, and LTV follows it", () => {
    const { m } = reviewsFor(noLoan, lowConfidence);
    expect(m.value).toBe(60_351_500);
    expect(m.balance).toBe(53_360_300);
    expect(m.equity).toBeNull();
    expect(m.ltv).toBeNull();
    expect(m.equityWithheldReason).toContain("equity is not shown");
    expect(m.valueConfidence).toBe("low");
  });

  it("creates no equity review and reaches the brief facts as unknown", () => {
    const { m, reviews } = reviewsFor(noLoan, lowConfidence);
    expect(reviews.map((r) => r.type)).not.toContain("equity_review");
    expect(reviews.map((r) => r.type)).not.toContain("home_equity_conversation");
    const facts = buildBriefFacts(person(m, reviews));
    expect(facts.estimated_equity_usd).toBeNull();
    expect(facts.estimated_ltv_pct).toBeNull();
    expect(facts.equity_withheld_reason).toBeTruthy();
    expect(deterministicBrief(person(m, reviews))).not.toMatch(/\$69,9|88\.4/);
  });

  it("rejects a generated brief that states the withheld equity", async () => {
    const { m, reviews } = reviewsFor(noLoan, lowConfidence);
    const out = await generateReviewBrief(person(m, reviews), async () =>
      "## Why now\nThey hold about $69,912 in equity on the home.",
    );
    expect(out.ai).toBe(false);
    expect(out.rejectedAttempts).toBe(1);
    expect(out.brief).not.toContain("69,912");
  });

  it("still uses the loan-derived estimate when there is no property record", () => {
    const m = deriveLenderFacts(
      { close_date: "2020-12-02", term_months: 360, loan_amount_at_close_cents: 30_000_000, rate_at_close: 3 },
      null,
      access,
      NOW,
    );
    expect(m.valueSource).toBe("loan_estimate");
    expect(m.equity).not.toBeNull();
  });
});

describe("a single snapshot cannot trigger growth language", () => {
  const actionable = canonical({
    value: 500_000,
    valueConfidence: "high",
    loanBalance: 200_000,
    equityDollars: 300_000,
    equityPct: 0.6,
    ltvPct: 40,
    equityActionable: true,
  });

  it("offers a neutral equity review and no milestone", () => {
    const { reviews } = reviewsFor(noLoan, actionable);
    const types = reviews.map((r) => r.type);
    expect(types).toContain("equity_review");
    expect(types).not.toContain("equity_milestone");
    expect(types).not.toContain("value_milestone");
    const support = { historicalComparison: false, ownershipKnown: false, equityKnown: true };
    for (const r of reviews) {
      for (const line of [r.blurb, ...r.why]) expect(checkClaimSupport(line, support).violations).toEqual([]);
    }
    expect(checkClaimSupport(REVIEW_TYPES.equity_review.blurb, support).ok).toBe(true);
    expect(
      checkClaimSupport(openerFor({ firstName: "Sam", askedToConnect: false, reviewType: "equity_review" }), support).ok,
    ).toBe(true);
  });

  it("invokes the model once, then falls back when the draft claims growth", async () => {
    const { m, reviews } = reviewsFor(noLoan, actionable);
    const p = person(m, reviews);
    let calls = 0;
    const attempts: number[] = [];
    const rejected: string[] = [];
    const out = await generateReviewBrief(
      p,
      async () => {
        calls++;
        return "## Why now\nTheir equity has increased meaningfully — a significant milestone driven by value growth.";
      },
      (attempt, v) => {
        attempts.push(attempt);
        rejected.push(...v.map((x) => x.code));
      },
    );
    expect(calls).toBe(1);
    expect(attempts).toEqual([1]);
    expect(out.ai).toBe(false);
    expect(out.rejectedAttempts).toBe(1);
    expect(out.version).toBe(REVIEW_BRIEF_VERSION);
    expect(rejected).toEqual(expect.arrayContaining(["unsupported_change", "unsupported_milestone"]));
    expect(out.brief).toBe(deterministicBrief(p));
    expect(out.brief).not.toMatch(/increas|milestone|growth|appreciat/i);
    expect(checkClaimSupport(out.brief, { historicalComparison: false, ownershipKnown: false, equityKnown: true }).ok).toBe(true);
  });

  it("does not call the model again when the call fails or returns nothing", async () => {
    const { m, reviews } = reviewsFor(noLoan, actionable);
    const p = person(m, reviews);
    for (const failing of [
      async () => {
        throw new Error("gateway unavailable");
      },
      async () => null,
      async () => "",
    ]) {
      let calls = 0;
      const out = await generateReviewBrief(p, async () => {
        calls++;
        return failing();
      });
      expect(calls).toBe(1);
      expect(out).toMatchObject({ ai: false, brief: deterministicBrief(p), rejectedAttempts: 0 });
    }
  });

  it("accepts a generated brief that only restates the current estimate", async () => {
    const { m, reviews } = reviewsFor(noLoan, actionable);
    const text = "## Why now\nA current equity estimate of $300,000 is on file.\n\n## Questions to ask\n- Are any projects coming up?";
    const out = await generateReviewBrief(person(m, reviews), async () => text);
    expect(out).toMatchObject({ ai: true, brief: text, rejectedAttempts: 0 });
  });
});

describe("a refinance date cannot become the purchase date", () => {
  const refi = { close_date: "2024-03-01", term_months: 360, loan_amount_at_close_cents: 30_000_000, rate_at_close: 6 };

  it("keeps ownership unknown when only a loan date exists", () => {
    const withLien = canonical({ value: 400_000, mortgageRecordedDate: "2024-03-01", purchaseDateOnRecord: null });
    for (const facts of [null, withLien]) {
      const { m, reviews } = reviewsFor(refi, facts);
      expect(m.loanAgeYears).toBeGreaterThan(2);
      expect(m.tenureYears).toBeNull();
      expect(m.purchaseDate).toBeNull();
      const types = reviews.map((r) => r.type);
      expect(types).not.toContain("ownership_anniversary");
      expect(types).not.toContain("move_planning");
      const facts2 = buildBriefFacts(person(m, reviews));
      expect(facts2.ownership_years).toBeNull();
      expect(facts2.mortgage_age_years).toBe(m.loanAgeYears);
    }
  });

  it("does not take the uploaded close date as a purchase when the record has no sale", () => {
    const f = factsFromRecord({ id: "c1", address_line1: "1 Main St", city: "X", state: "GA", zip: "30000", ...refi } as never, {
      address_normalized: "1 main st, x, ga 30000",
      avm: null, detail: null, tax: null, sales: null, permits: null, owner: null, mortgage: null,
    });
    expect(f.purchaseDateOnRecord ?? null).toBeNull();
    expect(deriveLenderFacts(refi, f, access, NOW).tenureYears).toBeNull();
  });

  it("only accepts a priced, non-financing recorded sale", () => {
    expect(recordedPurchaseDate({ date: "2025-10-10", amount: 575_000, docType: "Warranty Deed" })).toBe("2025-10-10");
    expect(recordedPurchaseDate({ date: "2025-10-17", amount: null, docType: "Deed" })).toBeNull();
    expect(recordedPurchaseDate({ date: "2025-10-17", amount: 540_869, docType: "Refinance Deed of Trust" })).toBeNull();
  });

  it("rejects ownership-timing claims when no purchase is recorded", async () => {
    const { m, reviews } = reviewsFor(refi, null);
    const out = await generateReviewBrief(person(m, reviews), async () =>
      "## Why now\nThey are in their first year in the home and settling in.",
    );
    expect(out.ai).toBe(false);
  });

  it("uses a recorded purchase for years owned, separate from mortgage age", () => {
    const m = deriveLenderFacts(noLoan, lowConfidence, access, NOW);
    expect(m.tenureYears).toBeCloseTo(1.1, 0);
    expect(m.purchaseDate).toBe("2025-10-10");
    expect(m.loanAgeYears).toBeCloseTo(1.1, 0);
  });
});

describe("brief rendering structure", () => {
  it("turns headings and bullets into blocks and keeps markup as text", () => {
    const blocks = parseBrief("## Why now\nA **current** estimate.\n\n- one\n- two <script>alert(1)</script>\n1. first");
    expect(blocks[0]).toEqual({ kind: "heading", text: "Why now" });
    expect(blocks[1]).toMatchObject({ kind: "paragraph", spans: [{ text: "A ", bold: false }, { text: "current", bold: true }, { text: " estimate.", bold: false }] });
    expect(blocks[2]).toMatchObject({ kind: "list", ordered: false });
    expect(blocks[2]?.kind === "list" && blocks[2].items[1]?.[0]?.text).toBe("two <script>alert(1)</script>");
    expect(blocks[3]).toMatchObject({ kind: "list", ordered: true });
    expect(JSON.stringify(blocks)).not.toContain("##");
  });
});
