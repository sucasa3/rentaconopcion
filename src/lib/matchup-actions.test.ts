import { describe, expect, it } from "vitest";
import { agentTopic, lenderTopic, matchupActionFor } from "./matchup-actions";

describe("role-specific Matchup action suggestions", () => {
  it("shows different conversations for the same equity signal", () => {
    expect(matchupActionFor("agent", "equity").label).not.toBe(
      matchupActionFor("lender", "equity").label,
    );
  });
  it("does not claim that a homeowner intends to sell or qualifies for a loan", () => {
    for (const audience of ["agent", "lender"] as const) {
      for (const category of ["move_up", "heloc", "recent_purchase", "equity"] as const) {
        const action = matchupActionFor(audience, category);
        expect(action.question).toMatch(/\?$/);
        expect(action.label).toBeTruthy();
      }
    }
  });
  it("uses a safe fallback for signals without a dedicated action", () => {
    expect(matchupActionFor("agent", "mortgage_age").label).toBe("Homeowner check-in");
    expect(matchupActionFor("lender", "permit_activity").label).toBe("Financing check-in");
  });
});

describe("Discovery suggestions", () => {
  it("requires a permitted agent channel and a known category", () => {
    expect(agentTopic("equity", null)).toBeNull();
    expect(agentTopic("equity", [{ available: false }])).toBeNull();
    expect(agentTopic("unknown", [{ available: true }])).toBeNull();
    expect(agentTopic("equity", [{ available: true }])).toBe("equity");
  });

  it("uses the visible review and keeps physical signals out of lender prompts", () => {
    expect(lenderTopic(undefined)).toBeNull();
    expect(lenderTopic("improvement_planning")).toBeNull();
    expect(lenderTopic("mortgage_checkup")).toBe("mortgage_review");
    expect(lenderTopic("recent_purchase")).toBe("recent_purchase");
  });

  it("localizes questions and fallback copy for both roles", () => {
    for (const audience of ["agent", "lender"] as const) {
      for (const category of ["equity", "recent_purchase", "permit_activity"] as const) {
        const es = matchupActionFor(audience, category, "es");
        expect(es.label).not.toBe(matchupActionFor(audience, category).label);
        expect(es.question).toMatch(/^¿.*\?$/);
      }
    }
  });
});
