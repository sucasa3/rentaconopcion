import { describe, expect, it } from "vitest";
import { buildReviews } from "./lender-workspace.server";
import { compareDaily, confirmationFor, openerFor } from "./lender-daily";

type Input = Parameters<typeof buildReviews>[0];
const base: Input = {
  clientId: "sample", legacy: [],
  facts: { estimated_value: 50_000_000, estimated_equity: 30_000_000, estimated_ltv: 40,
    estimated_mortgage_balance: 20_000_000, loan_age: 6, tenure_years: 8.4 },
  value: 50_000_000, equity: 30_000_000, ltv: 40, loanAgeYears: 6,
  tenureYears: 8.4, recordedRatePct: 6.75, rateFromRecord: true,
  engagementLine: null, askedToConnect: false, worked: false, daysSinceContact: 90,
};

describe("lender primary reason selection", () => {
  it("leads with a supported mortgage review rather than amount-only equity", () => {
    const reviews = buildReviews(base);
    expect(reviews[0].type).toBe("refinance_review");
    expect(reviews[0].why[0]).toContain("6.75%");
    expect(new Set(reviews.map(r => r.type)).size).toBe(reviews.length);
  });

  it("keeps the specific reason first when contact boosts cap scores at 100", () => {
    const reviews = buildReviews({ ...base, askedToConnect: true, engagementLine: "Replied to your last message" });
    expect(reviews[0].priority).toBe(100);
    expect(reviews[0].type).toBe("refinance_review");
    expect(reviews[0].why[0]).toContain("6.75%");
    expect(reviews[0].why).toContain("Replied to your last message");
  });

  it.each([null, 0, NaN, Infinity, -1])("does not promote refinance with invalid or absent rate %s", rate => {
    const reviews = buildReviews({ ...base, recordedRatePct: rate, legacy: [{
      category: "refinance_review", score: 100, source_fields: ["loan_age"], reasons: ["Review mortgage options"],
    }] });
    expect(reviews.some(r => r.type === "refinance_review")).toBe(false);
    expect(reviews[0].type).toBe("mortgage_checkup");
  });

  it("leads with a recorded anniversary when there is no supported refinance review", () => {
    const reviews = buildReviews({ ...base, recordedRatePct: null, tenureYears: 8,
      facts: { ...base.facts, tenure_years: 8 } });
    expect(reviews[0].type).toBe("ownership_anniversary");
  });

  it("distinguishes a recent recorded purchase from an ownership anniversary", () => {
    const reviews = buildReviews({ ...base, tenureYears: 0.2, recordedRatePct: null,
      facts: { ...base.facts, tenure_years: 0.2 } });
    expect(reviews[0].type).toBe("recent_purchase");
    expect(reviews.some(r => r.type === "ownership_anniversary")).toBe(false);
  });

  it.each([null, -0.1, 0.5, 4])("rejects stale or unsupported recent-purchase detections at tenure %s", tenureYears => {
    const reviews = buildReviews({ ...base, tenureYears, facts: { ...base.facts, tenure_years: tenureYears },
      legacy: [{ category: "recent_purchase", score: 100, source_fields: ["tenure_years"], reasons: ["Recently purchased"] }] });
    expect(reviews.some(r => r.type === "recent_purchase")).toBe(false);
  });

  it("retains generic equity as a fallback when it is the only evidence", () => {
    const reviews = buildReviews({ ...base, loanAgeYears: null, tenureYears: null, ltv: null,
      facts: { estimated_value: base.value, estimated_equity: base.equity } });
    expect(reviews.map(r => r.type)).toEqual(["equity_review"]);
    expect(reviews[0].priority).toBe(38);
  });

  it("caps legacy equity scores so they cannot displace a supported mortgage review", () => {
    const reviews = buildReviews({ ...base, equity: null, ltv: null, legacy: [{
      category: "equity", score: 100, source_fields: ["estimated_equity"], reasons: ["Current estimate available"],
    }] });
    expect(reviews[0].type).toBe("refinance_review");
    expect(reviews.find(r => r.type === "equity_review")?.priority).toBe(38);
  });

  it("does not manufacture diversity from withheld money, private home care, or missing provenance", () => {
    const reviews = buildReviews({ ...base, value: null, equity: null, ltv: null,
      loanAgeYears: null, tenureYears: null, recordedRatePct: null, facts: {}, legacy: [
        { category: "home_condition", source_fields: ["home_project_need"], reasons: ["Roof needs repair"] },
        { category: "equity", score: 100, reasons: ["Current equity estimate"] },
      ] });
    expect(reviews).toEqual([]);
  });

  it("never turns inferred no-lien equity into refinance or equity prospecting", () => {
    const reviews = buildReviews({ ...base, noActiveLien: true, equity: null, ltv: null,
      loanAgeYears: null, tenureYears: null, facts: { estimated_value: base.value } });
    expect(reviews).toEqual([]);
  });

  it("does not let legacy scores reintroduce inferred no-lien equity", () => {
    const reviews = buildReviews({ ...base, noActiveLien: true, equity: null, ltv: null, legacy: [
      { category: "equity", score: 100, source_fields: ["estimated_equity"], reasons: ["Current estimate available"] },
      { category: "heloc", score: 100, source_fields: ["estimated_ltv"], reasons: ["Current estimate available"] },
    ] });
    expect(reviews.some(r => ["equity_review", "home_equity_conversation", "refinance_review"].includes(r.type))).toBe(false);
  });

  it("keeps explicit requests ahead of stronger inferred signals across people", () => {
    const people = [
      { askedToConnect: false, contactable: true, priority: 100 },
      { askedToConnect: true, contactable: true, priority: 30 },
    ].sort(compareDaily);
    expect(people[0].askedToConnect).toBe(true);
  });
});

describe("actionable lender conversation", () => {
  it("asks about intent instead of inferring a move from tenure", () => {
    expect(confirmationFor("move_planning")).toContain("does not establish intent");
    expect(openerFor({ firstName: "Sam", askedToConnect: false, reviewType: "move_planning" })).toContain("considering a move?");
  });
  it("requires current loan terms and costs before discussing refinance savings", () => {
    expect(confirmationFor("refinance_review")).toContain("compare costs");
    expect(openerFor({ firstName: "Sam", askedToConnect: false, reviewType: "refinance_review" })).toContain("including costs");
  });
  it("uses the homeowner request rather than generic mortgage checks for inbound", () => {
    expect(confirmationFor("mortgage_checkup", true)).toContain("what they want help with");
  });
});
