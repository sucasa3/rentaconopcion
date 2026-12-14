import { describe, expect, it } from "vitest";
import { assembleHomeRecord } from "@/lib/home-record";
import { buildHomePlan } from "@/lib/home-plan";
import { pickDiscoveries, pickPlanItems, pickQuestions } from "@/lib/first-run";

const now = new Date("2026-12-14T12:00:00Z");
const record = assembleHomeRecord({
  address: "1 Test St, Miami, FL 33101",
  detail: { yearBuilt: 1990, beds: 3, baths: 2, sqft: 1500 },
  now,
});
const plan = buildHomePlan(record, now, []);

describe("first-run rules", () => {
  it("shows at most three discoveries and never an equity or value figure that is not on record", () => {
    const d = pickDiscoveries(record, plan, ["build_wealth", "buy_property"], now);
    expect(d.length).toBeLessThanOrEqual(3);
    expect(d.map((x) => x.id)).not.toContain("equity");
    expect(d.map((x) => x.id)).not.toContain("value");
  });

  it("puts a discovery matching the chosen goal first", () => {
    const d = pickDiscoveries(record, plan, ["stay_ahead_maintenance"], now);
    expect(d[0]?.id).toBe("systems_due");
  });

  it("asks at most two questions and only about estimated systems", () => {
    const q = pickQuestions(record);
    expect(q.length).toBeGreaterThan(0);
    expect(q.length).toBeLessThanOrEqual(2);
    const logged = assembleHomeRecord({
      address: "1 Test St, Miami, FL 33101",
      detail: { yearBuilt: 1990 },
      serviceLog: record.physical.timeline.map((t) => ({
        componentKey: t.key,
        action: "replaced",
        installedYear: 2000,
      })) as never,
      now,
    });
    expect(pickQuestions(logged)).toEqual([]);
  });

  it("leads with no more than five items taken from the existing plan", () => {
    const picked = pickPlanItems(plan, ["protect_investment"]);
    const all = [...plan.next90Days, ...plan.next12Months, ...plan.next3to5Years];
    expect(picked.length).toBeLessThanOrEqual(5);
    expect(picked.length).toBe(Math.min(5, all.length));
    for (const p of picked) expect(all).toContain(p);
  });
});
