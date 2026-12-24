import { describe, expect, it } from "vitest";
import { parseSystemUnknowns, withSystemUnknown } from "@/lib/system-unknowns";
import { buildSeasonalTasks } from "@/lib/seasonal-tasks";
import { buildHomePlan } from "@/lib/home-plan";
import { assembleHomeRecord } from "@/lib/home-record";
import { findingLevel } from "@/lib/finding-urgency";

const A = "1 test st|miami|fl|33101";
const B = "9 other ave|tampa|fl|33601";

describe("\"I don't know\" answers", () => {
  it("belong to one system of one home, not to the account", () => {
    const saved = withSystemUnknown(null, A, "roof", true);
    expect(parseSystemUnknowns(saved, A)).toEqual(["roof"]);
    expect(parseSystemUnknowns(saved, B)).toEqual([]);
    expect(parseSystemUnknowns(saved, null)).toEqual([]);
    const both = withSystemUnknown(saved, B, "hvac", true);
    expect(parseSystemUnknowns(both, A)).toEqual(["roof"]);
    expect(parseSystemUnknowns(both, B)).toEqual(["hvac"]);
  });

  it("can be changed later without touching other systems or homes", () => {
    const saved = withSystemUnknown(withSystemUnknown(null, A, "roof", true), A, "hvac", true);
    const cleared = withSystemUnknown(saved, A, "roof", false);
    expect(parseSystemUnknowns(cleared, A)).toEqual(["hvac"]);
    expect(parseSystemUnknowns({ keys: ["roof", "not_a_system"] }, A)).toEqual(["roof"]);
  });
});

describe("documented inspection concerns", () => {
  it("count as a concern however the report worded the urgency", () => {
    const now = new Date("2026-12-14T12:00:00Z");
    const finding = { system: "plumbing", urgency: "immediate", recommended_action: "Repair the leak" };
    const record = assembleHomeRecord({ address: "1 Test St, Miami, FL 33101", detail: { yearBuilt: 1990 }, findings: [finding], now } as never);
    expect(record.physical.openFindings).toBe(1);
    const plan = buildHomePlan(record, now, []);
    expect(plan.next90Days.map((i) => i.title)).toContain("Repair the leak");
    expect(findingLevel("12_months")).toBe("medium");
    expect(findingLevel("1_3_years")).toBeNull();
    expect(findingLevel(null)).toBeNull();
  });
});

describe("routine reminders", () => {
  const now = new Date("2026-12-14T12:00:00Z");

  it("are not due when there is no date on record", () => {
    const tasks = buildSeasonalTasks([], now);
    expect(tasks.every((t) => !t.due && t.suggested)).toBe(true);
    const record = assembleHomeRecord({ address: "1 Test St, Miami, FL 33101", detail: { yearBuilt: 1990 }, now } as never);
    const plan = buildHomePlan(record, now, []);
    expect(plan.next90Days.filter((i) => i.source === "seasonal")).toEqual([]);
    expect(plan.suggestions.length).toBe(tasks.length);
    expect(plan.suggestions.every((i) => i.optional === true)).toBe(true);
  });

  it("are due within 90 days only once a recorded date says the interval has passed", () => {
    const log = [
      { componentKey: "seasonal:hvac_filter", servicedOn: "2026-06-01" },
      { componentKey: "seasonal:gutters", servicedOn: "2026-11-01" },
    ];
    const record = assembleHomeRecord({ address: "1 Test St, Miami, FL 33101", detail: { yearBuilt: 1990 }, now } as never);
    const plan = buildHomePlan(record, now, log);
    expect(plan.next90Days.filter((i) => i.source === "seasonal").map((i) => i.key)).toEqual(["seasonal:hvac_filter"]);
    expect(plan.suggestions.map((i) => i.key)).not.toContain("seasonal:hvac_filter");
    expect(plan.suggestions.map((i) => i.key)).not.toContain("seasonal:gutters");
  });
});
