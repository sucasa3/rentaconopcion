import { describe, expect, it } from "vitest";
import { isCompleteAddress, parseAddressLine } from "@/lib/pending-home";

describe("address carried from the homepage into signup", () => {
  it("splits a full typed line so signup does not ask for it again", () => {
    const a = parseAddressLine("123 Main St., Roswell, ga 30075");
    expect(a).toEqual({ street: "123 Main St", city: "Roswell", state: "GA", zip: "30075" });
    expect(isCompleteAddress(a)).toBe(true);
  });

  it("keeps a street-only entry for correction instead of treating it as matchable", () => {
    const a = parseAddressLine("123 Main St");
    expect(a.street).toBe("123 Main St");
    expect(isCompleteAddress(a)).toBe(false);
  });

  it("accepts a street with only a ZIP, or with city and state", () => {
    expect(isCompleteAddress({ street: "123 Main St", city: "", state: "", zip: "30075" })).toBe(true);
    expect(isCompleteAddress({ street: "123 Main St", city: "Roswell", state: "GA", zip: "" })).toBe(true);
    expect(isCompleteAddress({ street: "123 Main St", city: "Roswell", state: "", zip: "" })).toBe(false);
  });
});
