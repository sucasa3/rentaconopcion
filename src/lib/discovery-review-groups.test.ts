import { describe, expect, it } from "vitest";
import { reviewGroupOf } from "./discovery";

describe("Matchup discovery lender review groups", () => {
  it("places post-purchase check-ins under plans and timing", () => {
    expect(reviewGroupOf("recent_purchase")).toBe("plans");
    expect(reviewGroupOf("ownership_anniversary")).toBe("plans");
  });

  it("keeps mortgage and equity conversations separate", () => {
    expect(reviewGroupOf("refinance_review")).toBe("mortgage_review");
    expect(reviewGroupOf("mortgage_checkup")).toBe("mortgage_review");
    expect(reviewGroupOf("equity_review")).toBe("equity");
  });

  it("keeps improvement reviews in other signals", () => {
    expect(reviewGroupOf("improvement_planning")).toBe("other");
  });
});
