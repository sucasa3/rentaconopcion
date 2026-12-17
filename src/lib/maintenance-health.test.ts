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

  it("is up to date when only future maintenance exists", () => {
    expect(maintenanceHealth({ serviceLog: primaries, timeline: confirmed, state: {}, now })).toEqual({ kind: "up_to_date" });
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
    expect(result).toEqual({ kind: "up_to_date" });
  });

  it("needs review when nothing is on record", () => {
    expect(maintenanceHealth({ serviceLog: [], timeline: estimated, state: {}, now })).toEqual({ kind: "needs_review" });
  });
});
