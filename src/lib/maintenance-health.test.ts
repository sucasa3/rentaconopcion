import { describe, expect, it } from "vitest";
import { computeHomeScore } from "@/lib/home-score";
import { maintenanceHealth } from "@/lib/maintenance-health";
import { buildMaintenanceTimeline } from "@/lib/maintenance-rules";

const now = new Date("2026-12-17T12:00:00Z");
const confirm = (componentKey: string, installedYear: number) => ({ componentKey, action: "confirmed", installedYear });
const primaries = [confirm("roof", 2018), confirm("hvac", 2019), confirm("water_heater", 2020), confirm("electrical", 2015)];

describe("Home Score with unknown windows and siding", () => {
  it("shows a score once the four primary systems are confirmed", () => {
    const result = computeHomeScore({ timeline: buildMaintenanceTimeline(1989, [], now, primaries), hasAddress: true });
    expect(result.explain.assumedPenalty).toBe(false);
    expect(result.explain.tracked).toBe(4);
    expect(result.breakdown.find((b) => b.key === "components")?.earned).toBe(60);
  });

  it("still asks for confirmation while a primary system is aged from the build year", () => {
    const result = computeHomeScore({ timeline: buildMaintenanceTimeline(1989, [], now, primaries.slice(1)), hasAddress: true });
    expect(result.explain.assumedPenalty).toBe(true);
  });

  it("scores a secondary system once its installation is on record", () => {
    const log = [...primaries, confirm("windows", 1990)];
    const result = computeHomeScore({ timeline: buildMaintenanceTimeline(1989, [], now, log), hasAddress: true });
    expect(result.explain.tracked).toBe(5);
    expect(result.breakdown.find((b) => b.key === "components")?.earned).toBeLessThan(60);
  });
});

describe("maintenance percentage", () => {
  const confirmed = buildMaintenanceTimeline(1989, [], now, primaries);
  const estimated = buildMaintenanceTimeline(1989, [], now);
  const filter = (servicedOn: string) => ({ componentKey: "seasonal:hvac_filter", action: "serviced", servicedOn });

  it("keeps maintenance unknown after all four installation years are confirmed", () => {
    expect(maintenanceHealth({ serviceLog: primaries, timeline: confirmed, state: {}, now })).toEqual({ kind: "needs_review" });
  });

  it("updates the Home Score and known systems without crediting maintenance", () => {
    const answers = [confirm("hvac", 2022), confirm("water_heater", 2022)];
    const timeline = buildMaintenanceTimeline(1989, [], now, answers);
    const before = computeHomeScore({ timeline: estimated, hasAddress: true, assumedAges: "neutral" });
    const after = computeHomeScore({ timeline, hasAddress: true, assumedAges: "neutral" });
    expect(before.explain.known).toBe(0);
    expect(after.explain.known).toBe(2);
    expect(after.score).toBeGreaterThan(before.score);
    expect(maintenanceHealth({ serviceLog: answers, timeline, state: {}, now })).toEqual({ kind: "needs_review" });
  });

  it("does not treat a permit year as maintenance history", () => {
    const timeline = confirmed.filter((item) => item.source !== "year_built").map((item) => ({ ...item, source: "permit" as const, confirmed: false }));
    expect(maintenanceHealth({ serviceLog: [], timeline, state: {}, now })).toEqual({ kind: "needs_review" });
  });

  it("still shows zero percent for a known overdue system without completed work", () => {
    const answers = [confirm("water_heater", 2000)];
    const timeline = buildMaintenanceTimeline(1989, [], now, answers);
    expect(maintenanceHealth({ serviceLog: answers, timeline, state: {}, now })).toEqual({ kind: "share", share: 0, completed: 0, due: 1 });
  });

  it("updates to 100 percent only after actual care is recorded", () => {
    const log = [...primaries, filter("2026-12-01")];
    expect(maintenanceHealth({ serviceLog: log, timeline: confirmed, state: {}, now })).toEqual({ kind: "share", share: 1, completed: 1, due: 1 });
  });

  it("retains up-to-date status for dated older work with no open obligation", () => {
    const log = [{ componentKey: "roof", action: "replaced", installedYear: 2018, servicedOn: "2018-06-01" }];
    const timeline = buildMaintenanceTimeline(1989, [], now, log);
    expect(maintenanceHealth({ serviceLog: log, timeline, state: {}, now })).toEqual({ kind: "up_to_date" });
  });

  it("credits maintenance recorded in service history", () => {
    const result = maintenanceHealth({ serviceLog: [filter("2026-11-20")], timeline: estimated, state: {}, now });
    expect(result).toMatchObject({ kind: "share", share: 1, completed: 1, due: 1 });
  });

  it("counts the same completion once when it is in the checklist and the history", () => {
    const result = maintenanceHealth({
      serviceLog: [filter("2026-11-20"), filter("2026-11-20")],
      timeline: estimated,
      state: { "seasonal:hvac_filter": "done" },
      now,
    });
    expect(result).toMatchObject({ kind: "share", completed: 1, due: 1 });
  });

  it("credits a checklist completion on its own", () => {
    const result = maintenanceHealth({ serviceLog: [], timeline: estimated, state: { "seasonal:gutters": "done" }, now });
    expect(result).toMatchObject({ kind: "share", share: 1, completed: 1, due: 1 });
  });

  it("lowers the percentage for overdue maintenance, including older than a year", () => {
    const log = [filter("2026-11-20"), { componentKey: "seasonal:gutters", action: "serviced", servicedOn: "2025-03-01" }];
    const result = maintenanceHealth({ serviceLog: log, timeline: estimated, state: {}, now });
    expect(result).toMatchObject({ kind: "share", share: 0.5, completed: 1, due: 2 });
  });

  it("leaves out dismissed tasks and never counts a confirmation as work", () => {
    const log = [{ componentKey: "seasonal:gutters", action: "serviced", servicedOn: "2025-03-01" }, ...primaries];
    const result = maintenanceHealth({ serviceLog: log, timeline: confirmed, state: { "seasonal:gutters": "dismissed" }, now });
    expect(result).toEqual({ kind: "needs_review" });
  });

  it("needs review when nothing is on record", () => {
    expect(maintenanceHealth({ serviceLog: [], timeline: estimated, state: {}, now })).toEqual({ kind: "needs_review" });
  });
});
