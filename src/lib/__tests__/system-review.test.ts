import { describe, expect, it } from "vitest";
import { APPROX_YEAR_NOTE, buildMaintenanceTimeline } from "@/lib/maintenance-rules";
import { reviewCase, reviewCompletion, reviewOrder, reviewOutcome, reviewQueue } from "@/lib/system-review";

const now = new Date("2026-12-15");
const permits = [{ date: "2015-06-10", description: "Re-roof, architectural shingles" }];
const find = (items: ReturnType<typeof buildMaintenanceTimeline>, key: string) =>
  items.find((i) => i.key === key)!;
const blank = { servicedOn: null, brand: null, model: null, warrantyYears: null, provider: null };

describe("system review", () => {
  const base = buildMaintenanceTimeline(1988, permits, now);
  const roof = find(base, "roof");
  const heater = find(base, "water_heater");

  it("asks the question that matches what is on file", () => {
    expect(reviewCase(heater)).toBe("unknown");
    expect(reviewCase(roof)).toBe("permit");
    expect(roof.permit).toEqual({ date: "2015-06-10", scope: "Re-roof, architectural shingles" });
  });

  it("saves nothing for Not sure or Skip", () => {
    for (const answer of ["not_sure", "skip"] as const) {
      expect(reviewOutcome(roof, answer, 2020, 2026).kind).toBe("none");
      expect(reviewOutcome(heater, answer, 2020, 2026).kind).toBe("none");
    }
  });

  it("saves a confirmed year as a confirmation, approximate, never as a replacement", () => {
    expect(reviewOutcome(heater, "confirm_year", 2019, 2026)).toEqual({
      kind: "save",
      data: {
        componentKey: "water_heater",
        action: "confirmed",
        installedYear: 2019,
        ...blank,
        notes: APPROX_YEAR_NOTE,
      },
    });
  });

  it("does not take a permit's year as the installation year until the homeowner says so", () => {
    expect(reviewOutcome(roof, "still_current", null, 2026)).toEqual({
      kind: "ask_year",
      suggested: 2015,
    });
    const yes = reviewOutcome(roof, "confirm_year", 2015, 2026);
    expect(yes.kind).toBe("save");
    if (yes.kind !== "save") return;
    expect(yes.data.action).toBe("confirmed");
    expect(yes.data.installedYear).toBe(2015);
    expect(yes.data.notes?.startsWith(APPROX_YEAR_NOTE)).toBe(true);
    expect(yes.data.notes).toContain("2015-06-10");
    const other = reviewOutcome(roof, "confirm_year", 2016, 2026);
    expect(other.kind === "save" && other.data.installedYear).toBe(2016);
  });

  it("Still current keeps the year, details and approximate marker, and is not asked twice", () => {
    const prior = {
      id: "1",
      componentKey: "water_heater",
      action: "replaced",
      installedYear: 2012,
      brand: "Rheem",
      notes: APPROX_YEAR_NOTE,
    };
    const saved = find(buildMaintenanceTimeline(1988, permits, now, [prior]), "water_heater");
    const outcome = reviewOutcome(saved, "still_current", null, 2026, prior);
    expect(outcome).toEqual({
      kind: "save",
      data: {
        componentKey: "water_heater",
        action: "confirmed",
        installedYear: 2012,
        ...blank,
        brand: "Rheem",
        notes: APPROX_YEAR_NOTE,
      },
    });
    if (outcome.kind !== "save") return;
    // Newest first, as the log is read.
    const after = buildMaintenanceTimeline(1988, permits, now, [
      { id: "2", ...outcome.data },
      prior,
    ]);
    const confirmed = find(after, "water_heater");
    expect(confirmed.confirmed).toBe(true);
    expect(confirmed.installedYear).toBe(2012);
    expect(confirmed.approximate).toBe(true);
    // A confirmed 14-year-old water heater still gets age-based guidance.
    expect(confirmed.status).toBe("overdue");
    expect(reviewOutcome(confirmed, "still_current", null, 2026)).toEqual({ kind: "same" });
    expect(reviewQueue("all", after)).not.toContain("water_heater");
    expect(reviewQueue("water_heater", after)[0]).toBe("water_heater");
  });

  it('does not ask again about a system answered "I don\'t know", unless it is opened directly', () => {
    const items = buildMaintenanceTimeline(1988, [], now, []);
    expect(reviewQueue("all", items)).toContain("roof");
    expect(reviewQueue("all", items, ["roof"])).not.toContain("roof");
    expect(reviewQueue("roof", items, ["roof"])[0]).toBe("roof");
    // The answer itself saves no age, status or maintenance entry.
    expect(reviewOutcome(find(items, "roof"), "not_sure", null, 2026)).toEqual({ kind: "none" });
  });

  it('remembers "I don\'t know" for a system with a permit or an approximate year, leaving the record unconfirmed', () => {
    const permit = base;
    const roofItem = roof;
    expect(roofItem.source).toBe("permit");
    expect(reviewQueue("all", permit, ["roof"])).not.toContain("roof");
    expect(reviewQueue("roof", permit, ["roof"])[0]).toBe("roof");
    expect(reviewOutcome(roofItem, "not_sure", null, 2026)).toEqual({ kind: "none" });
    expect(roofItem.confirmed).not.toBe(true);
    expect(roofItem.installedYear).toBe(2015);
  });

  it("only an explicit replacement is saved as replaced", () => {
    const outcome = reviewOutcome(roof, "replaced", 2022, 2026);
    expect(outcome.kind === "save" && outcome.data.action).toBe("replaced");
  });

  it("rejects a missing, future or earlier year", () => {
    expect(reviewOutcome(heater, "confirm_year", null, 2026).kind).toBe("invalid");
    expect(reviewOutcome(heater, "confirm_year", 2031, 2026).kind).toBe("invalid");
    expect(reviewOutcome(roof, "replaced", 2010, 2026)).toEqual({
      kind: "invalid",
      reason: "after",
      year: 2015,
    });
  });

  it("starts at the system that was opened and keeps a fixed order", () => {
    expect(reviewOrder("water_heater")[0]).toBe("water_heater");
    expect(reviewOrder("water_heater")).toHaveLength(6);
    expect(reviewOrder("all")[0]).toBe("roof");
  });
});

describe("short Home review", () => {
  it("asks at most the four primary systems even when all six are unknown", () => {
    const items = buildMaintenanceTimeline(1950, [], now);
    expect(reviewQueue("all", items)).toEqual(["roof", "hvac", "water_heater", "electrical"]);
    expect(reviewQueue("all", items, ["roof", "hvac", "water_heater", "electrical"])).toEqual([]);
    // An unknown answer did not convert the underlying age into a confirmation.
    expect(items.every((item) => !item.confirmed)).toBe(true);
  });

  it("still allows an explicitly opened secondary system to be edited", () => {
    const items = buildMaintenanceTimeline(1950, [], now);
    expect(reviewQueue("windows", items)[0]).toBe("windows");
    expect(reviewQueue("all", items)).not.toContain("windows");
  });
});

it("distinguishes saved, unknown and deferred review completion", () => {
  expect(reviewCompletion(0,0)).toEqual({title:"qw.review_done",body:"qw.review_done_body"});
  expect(reviewCompletion(0,4).body).toBe("qw.unknown_body");
  expect(reviewCompletion(1,3)).toEqual({title:"qw.deferred_title",body:"qw.deferred_body"});
});
