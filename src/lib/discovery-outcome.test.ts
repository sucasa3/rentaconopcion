import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { discoveryOptions, discoveryReminder } from "./discovery-outcome";
import { OUTCOME_STAGES } from "./next-best-action";

describe("Discovery outcome reminders", () => {
  const options = { timezone: "America/New_York", date: "2027-03-15" };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-03-12T15:00:00Z"));
  });
  afterEach(() => { vi.useRealTimers(); });

  it("uses the professional's local 9 AM across daylight saving time", () => {
    for (const stage of ["talked", "no_answer"]) {
      expect(discoveryReminder(stage, options)).toBe("2027-03-15T13:00:00.000Z");
    }
  });

  it("leaves the existing role cadence in control without an explicit date", () => {
    for (const stage of OUTCOME_STAGES) {
      expect(discoveryReminder(stage, { timezone: "UTC" })).toBeNull();
    }
  });

  it("rejects dates on terminal and active workflow outcomes", () => {
    for (const stage of ["not_interested", "closed", "appointment", "application"]) {
      expect(() => discoveryReminder(stage, options)).toThrow();
    }
  });

  it("rejects unsupported stages, invalid dates and elapsed reminders", () => {
    expect(() => discoveryReminder("follow_up", options)).toThrow();
    expect(discoveryOptions.safeParse({ ...options, date: "2027-02-29" }).success).toBe(false);
    for (const date of ["2027-03-12", "2031-03-12"]) {
      expect(() => discoveryReminder("talked", { ...options, date })).toThrow();
    }
  });
});
