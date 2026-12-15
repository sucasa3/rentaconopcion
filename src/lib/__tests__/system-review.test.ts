import { describe, expect, it } from "vitest";
import { APPROX_YEAR_NOTE, buildMaintenanceTimeline } from "@/lib/maintenance-rules";
import { reviewCase, reviewOrder, reviewOutcome } from "@/lib/system-review";

const now = new Date("2026-12-15");
const permits = [{ date: "2015-06-10", description: "Re-roof, architectural shingles" }];
const find = (items: ReturnType<typeof buildMaintenanceTimeline>, key: string) => items.find((i) => i.key === key)!;

describe("system review", () => {
  const base = buildMaintenanceTimeline(1988, permits, now);
  const roof = find(base, "roof");
  const heater = find(base, "water_heater");

  it("asks the question that matches what is on file", () => {
    expect(reviewCase(heater)).toBe("unknown");
    expect(reviewCase(roof)).toBe("permit");
    expect(roof.permit).toEqual({ date: "2015-06-10", scope: "Re-roof, architectural shingles" });
  });

  it("saves nothing for Still current, Not sure or Skip", () => {
    for (const answer of ["still_current", "not_sure", "skip"] as const) {
      expect(reviewOutcome(roof, answer, 2020, 2026).kind).toBe("none");
      expect(reviewOutcome(heater, answer, 2020, 2026).kind).toBe("none");
    }
  });

  it("saves an explicit year as approximate, without a made-up date", () => {
    const outcome = reviewOutcome(heater, "replaced", 2019, 2026);
    expect(outcome).toEqual({
      kind: "save",
      data: { componentKey: "water_heater", action: "replaced", installedYear: 2019, notes: APPROX_YEAR_NOTE },
    });
  });

  it("does not save the same confirmation twice", () => {
    const log = [{ id: "1", componentKey: "water_heater", action: "replaced", installedYear: 2019, notes: APPROX_YEAR_NOTE }];
    const saved = find(buildMaintenanceTimeline(1988, permits, now, log), "water_heater");
    expect(reviewCase(saved)).toBe("logged");
    expect(saved.approximate).toBe(true);
    expect(reviewOutcome(saved, "replaced", 2019, 2026)).toEqual({ kind: "same", year: 2019 });
  });

  it("rejects a missing, future or earlier year", () => {
    expect(reviewOutcome(heater, "replaced", null, 2026).kind).toBe("invalid");
    expect(reviewOutcome(heater, "replaced", 2031, 2026).kind).toBe("invalid");
    expect(reviewOutcome(roof, "replaced", 2010, 2026)).toEqual({ kind: "invalid", reason: "after", year: 2015 });
  });

  it("starts at the system that was opened and keeps a fixed order", () => {
    expect(reviewOrder("water_heater")[0]).toBe("water_heater");
    expect(reviewOrder("water_heater")).toHaveLength(6);
    expect(reviewOrder("all")[0]).toBe("roof");
  });
});
