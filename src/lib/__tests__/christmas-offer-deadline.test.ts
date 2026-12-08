import { describe, expect, it } from "vitest";
import { christmasOfferEnded } from "../christmas-offer-content";

describe("Christmas offer deadline (Eastern time)", () => {
  it("keeps December 18, 2026 inclusive through its last millisecond", () => {
    expect(christmasOfferEnded(new Date("2026-12-18T23:59:59.999-05:00"))).toBe(false);
  });

  it("ends at midnight Eastern on December 19, not midnight UTC", () => {
    expect(christmasOfferEnded(new Date("2026-12-19T00:00:00Z"))).toBe(false);
    expect(christmasOfferEnded(new Date("2026-12-19T05:00:00Z"))).toBe(true);
  });
});