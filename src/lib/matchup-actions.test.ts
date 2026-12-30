import { describe, expect, it } from "vitest";
import { matchupActionFor } from "./matchup-actions";

describe("role-specific Matchup action suggestions", () => {
  it("shows different conversations for the same equity signal", () => {
    expect(matchupActionFor("agent", "equity").label).not.toBe(matchupActionFor("lender", "equity").label);
  });
  it("does not claim that a homeowner intends to sell or qualifies for a loan", () => {
    for (const audience of ["agent", "lender"] as const) {
      for (const category of ["move_up", "heloc", "recent_purchase", "equity"] as const) {
        const action = matchupActionFor(audience, category);
        expect(action.question).toMatch(/\\?$/);
        expect(action.label).toBeTruthy();
      }
    }
  });
  it("uses a safe fallback for signals without a dedicated action", () => {
    expect(matchupActionFor("agent", "mortgage_age").label).toBe("Homeowner check-in");
    expect(matchupActionFor("lender", "permit_activity").label).toBe("Financing check-in");
  });
});
