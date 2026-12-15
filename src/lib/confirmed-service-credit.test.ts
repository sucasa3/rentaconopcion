import { describe, expect, it } from "vitest";
import { assembleHomeRecord } from "./home-record";
import { computeHomeScore } from "./home-score";
import { buildMaintenanceTimeline, completedServiceCount, type ServiceLogLike } from "./maintenance-rules";

const now = new Date("2026-12-15T12:00:00Z");
const confirmed: ServiceLogLike = { id: "c1", componentKey: "roof", action: "confirmed", installedYear: 2015 };
const serviced: ServiceLogLike = { id: "s1", componentKey: "hvac", action: "serviced", servicedOn: "2025-05-01" };
const replaced: ServiceLogLike = { id: "r1", componentKey: "water_heater", action: "replaced", installedYear: 2021 };

function score(log: ServiceLogLike[]) {
  const timeline = buildMaintenanceTimeline(1988, [], now, log);
  return computeHomeScore({ timeline, hasAddress: true, hasLogs: completedServiceCount(log) > 0 });
}

describe("confirmed entries are information, not completed service", () => {
  it("a confirmation updates the system's age but earns no service-history credit", () => {
    const timeline = buildMaintenanceTimeline(1988, [], now, [confirmed]);
    const roof = timeline.find((t) => t.key === "roof");
    expect(roof?.installedYear).toBe(2015);
    expect(roof?.source).toBe("logged");
    expect(roof?.confirmed).toBe(true);
    expect(completedServiceCount([confirmed])).toBe(0);
    expect(score([confirmed]).explain.hasLogs).toBe(false);
  });

  it("the records credit is the same with or without a confirmation of the same year", () => {
    const same = computeHomeScore({
      timeline: buildMaintenanceTimeline(1988, [], now, [confirmed]),
      hasAddress: true,
      hasLogs: true,
    });
    expect(same.score - score([confirmed]).score).toBe(5);
  });

  it("actual service and replacement keep the credit, also next to a confirmation", () => {
    expect(completedServiceCount([serviced])).toBe(1);
    expect(completedServiceCount([replaced])).toBe(1);
    expect(completedServiceCount([confirmed, serviced, replaced])).toBe(2);
    expect(score([confirmed, replaced]).explain.hasLogs).toBe(true);
  });

  it("the shared Home Record counts only completed work as service history", () => {
    const base = { now, address: "1 Test Way", detail: { yearBuilt: 1988 } };
    const only = assembleHomeRecord({ ...base, serviceLog: [confirmed] });
    const both = assembleHomeRecord({ ...base, serviceLog: [confirmed, serviced] });
    expect(only.physical.timeline.find((t) => t.key === "roof")?.installedYear).toBe(2015);
    expect(only.physical.serviceLogCount).toBe(0);
    expect(both.physical.serviceLogCount).toBe(1);
  });
});
