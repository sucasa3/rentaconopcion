import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { offerContent } from "../christmas-offer-content";
import { packageCopy } from "../christmas-package";

describe("2027 homeowner-planning offer has no deadline", () => {
  it("checkout start has no date-based cutoff", () => {
    const source = readFileSync(new URL("../christmas-package.functions.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/OfferEnded|reason: "ended"|Date\.parse/);
  });

  it("customer-facing copy carries no Christmas wording or December date", () => {
    const all = JSON.stringify([
      offerContent("lender", "en"), offerContent("lender", "es"), offerContent("closing", "en"), offerContent("closing", "es"),
      packageCopy("en"), packageCopy("es"),
    ]);
    expect(all).not.toMatch(/christmas|navid|december|diciembre|gift|regal/i);
  });
});
