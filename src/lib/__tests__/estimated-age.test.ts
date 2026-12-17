import { describe, expect, it } from "vitest";
import { computeHomeScore } from "@/lib/home-score";
import { buildMaintenanceTimeline } from "@/lib/maintenance-rules";

describe("system age known only from the build year", () => {
  const timeline = buildMaintenanceTimeline(1988, [], new Date("2026-12-15"));

  it("is worded as an age to confirm, never as overdue", () => {
    const result = computeHomeScore({ timeline, hasAddress: true });
    expect(result.explain.overdue).toBe(0);
    expect(result.explain.dueSoon).toBe(0);
    // Only the four primary systems are scored while windows and siding are unknown.
    expect(result.explain.toConfirm).toBe(4);
    expect(result.topActions.join(" ")).not.toMatch(/past its expected life/);
  });

  it("leaves the numeric score formula untouched", () => {
    // Wording changed; the credit for each system still follows its estimated age.
    const components = computeHomeScore({ timeline, hasAddress: true }).breakdown.find((b) => b.key === "components");
    expect(components?.earned).toBeLessThan(components?.max ?? 0);
  });
});

describe("score display when assumed ages lower the score", () => {
  const now = new Date("2026-12-15");

  it("flags the score as needing confirmation", () => {
    const result = computeHomeScore({ timeline: buildMaintenanceTimeline(1988, [], now), hasAddress: true });
    expect(result.explain.assumedPenalty).toBe(true);
  });

  it("keeps the numeric score when no assumed age is lowering it", () => {
    // A new home: every age is still estimated, but nothing is near the end of its life.
    const result = computeHomeScore({ timeline: buildMaintenanceTimeline(2025, [], now), hasAddress: true });
    expect(result.explain.assumedPenalty).toBe(false);
  });
});
