import { describe, expect, it } from "vitest";
import type { PlanItem } from "@/lib/home-plan";
import { assembleHomeRecord } from "@/lib/home-record";
import { buildHomePlan } from "@/lib/home-plan";
import { pickDiscoveries, pickPlanItems, pickQuestions } from "@/lib/first-run";
import {
  FIRST_RUN_QUICK_REPLIES,
  detectFirstRunIntent,
  detectFirstRunUncertainty,
  nextFirstRunQuestion,
  detectFirstRunPriority,
  rentalCashflowInputs,
  proposeFirstRunActions,
  stripQuestions,
  firstRunFollowUp,
  firstRunPlanSave,
} from "@/lib/first-run-actions";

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
    // Ages assumed from the build year alone are not a concern and create no task.
    expect(pickDiscoveries(record, plan, ["stay_ahead_maintenance"], now).map((x) => x.id)).not.toContain("systems_due");
    expect([...plan.next90Days, ...plan.next12Months, ...plan.next3to5Years].filter((i) => i.source === "component")).toEqual([]);
    const aged = assembleHomeRecord({
      address: "1 Test St, Miami, FL 33101",
      detail: { yearBuilt: 1990 },
      serviceLog: [{ componentKey: "water_heater", action: "replaced", installedYear: 2005 }] as never,
      now,
    });
    const agedPlan = buildHomePlan(aged, now, []);
    // A system whose age is on record keeps its real concern.
    expect(pickDiscoveries(aged, agedPlan, ["stay_ahead_maintenance"], now)[0]?.id).toBe("systems_due");
    expect(agedPlan.next90Days.map((i) => i.key)).toContain("component:water_heater");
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

  it("offers exactly three supported actions for a sale, not only generic maintenance", () => {
    const actions = proposeFirstRunActions(plan, ["build_wealth", "prepare_to_move"], "sell");
    expect(actions).toHaveLength(3);
    expect(actions.map((action) => action.key)).toEqual([
      "goal:sell_financing",
      "goal:sell_records",
      "goal:sell_checklist",
    ]);
    expect(actions.every((action) => action.kind === "goal")).toBe(true);
  });

  it("changes all three proposed actions when the home will be kept as a rental", () => {
    const sell = proposeFirstRunActions(plan, ["build_wealth", "prepare_to_move"], "sell");
    const rent = proposeFirstRunActions(plan, ["build_wealth", "prepare_to_move"], "rent");
    expect(rent).toHaveLength(3);
    expect(rent.map((action) => action.key)).not.toEqual(sell.map((action) => action.key));
    expect(rent.every((action) => action.key.includes("rental"))).toBe(true);
  });

  it("recognizes typed sell and rental answers in English and Spanish", () => {
    expect(detectFirstRunIntent("I may sell next year")).toBe("sell");
    expect(detectFirstRunIntent("Quiero conservarla para alquilarla")).toBe("rent");
  });

  it("treats 'Just exploring' as uncertainty: a new question, then an exploratory plan", () => {
    expect(detectFirstRunUncertainty("Just exploring")).toBe(true);
    expect(detectFirstRunUncertainty("Solo estoy explorando")).toBe(true);
    expect(detectFirstRunUncertainty("Keep it long term")).toBe(false);

    const afterRent = nextFirstRunQuestion({ answered: "move_initial", intent: "rent", uncertain: false, priorReplies: 0 });
    expect(afterRent).toBe("rent_followup");
    const afterExploring = nextFirstRunQuestion({ answered: "rent_followup", intent: "rent", uncertain: true, priorReplies: 1 });
    expect(afterExploring).toBe("exploring_followup");
    expect(nextFirstRunQuestion({ answered: "exploring_followup", intent: "rent", uncertain: false, priorReplies: 2 })).toBeNull();

    const ids = proposeFirstRunActions(plan, ["build_wealth", "prepare_to_move"], "rent", true).map((a) => a.key);
    expect(ids).toEqual(["goal:explore_numbers", "goal:explore_records", "goal:explore_options"]);
  });

  it("only offers quick answers that belong to the question asked, and removes the assistant's own questions", () => {
    expect(FIRST_RUN_QUICK_REPLIES.rent_followup).toEqual(["rent_soon", "long_term", "exploring"]);
    expect(FIRST_RUN_QUICK_REPLIES.exploring_followup).not.toContain("rent_soon");
    expect(FIRST_RUN_QUICK_REPLIES.last_followup).toEqual([]);
    expect(stripQuestions("That makes sense. Are any repairs needed before tenants move in?")).toBe("That makes sense.");
  });
  it("leads the plan with the rent-versus-costs comparison the homeowner asked for, keeping them undecided", () => {
    const said =
      "My priority is figuring out whether rental income would cover all my monthly costs. I haven\u2019t decided whether or when to move.";
    expect(detectFirstRunPriority(said)).toBe("rental_cashflow");
    expect(detectFirstRunPriority("Quiero saber si el alquiler cubre mis gastos")).toBe("rental_cashflow");
    expect(detectFirstRunPriority("Just exploring")).toBeNull();
    expect(detectFirstRunUncertainty(said)).toBe(true);

    const keys = proposeFirstRunActions(plan, ["build_wealth", "prepare_to_move"], "rent", true, "rental_cashflow").map((a) => a.key);
    expect(keys).toEqual(["goal:rental_cashflow", "goal:explore_records", "goal:explore_options"]);
  });

  it("names missing rent-comparison inputs instead of assuming figures", () => {
    expect(rentalCashflowInputs(null).known).toEqual([]);
    const some = rentalCashflowInputs({ value: 400000, taxAmount: null, loanBalance: 250000, rate: null });
    expect(some.known).toEqual(["value", "balance"]);
    expect(some.missing).toEqual(["rent", "payment", "insurance", "hoa", "upkeep", "vacancy", "tax", "rate"]);
  });

  it("asks a follow-up only when the answer changes the suggested steps", () => {
    expect(firstRunFollowUp(["build_wealth", "reduce_expenses"])).toBeNull();
    expect(firstRunFollowUp(["stay_ahead_maintenance"])).toBeNull();
    expect(firstRunFollowUp([])).toBeNull();
    expect(firstRunFollowUp(["build_wealth", "prepare_to_move"])).toBe("move_initial");
  });

  it("saves recommended priorities automatically but never replaces saved ones", () => {
    const item = (key: string): PlanItem => ({
      key,
      title: key,
      why: key,
      horizon: "next90Days",
      costBand: null,
      urgency: "low",
      category: null,
      source: "review",
    });
    const proposed = [item("goal:review_money"), item("seasonal:gutters"), item("component:roof")];
    const planItems = [item("seasonal:gutters"), item("component:roof"), item("component:hvac")];

    const fresh = firstRunPlanSave({ proposed, planItems, savedItems: [], savedKeys: [] });
    expect(fresh.selectedKeys).toEqual(["goal:review_money", "seasonal:gutters", "component:roof"]);
    expect(fresh.items.map((i) => i.key)).toEqual([
      "goal:review_money",
      "seasonal:gutters",
      "component:roof",
      "component:hvac",
    ]);

    const kept = firstRunPlanSave({
      proposed,
      planItems,
      savedItems: [item("goal:sell_records"), item("component:hvac"), item("old:unselected")],
      savedKeys: ["goal:sell_records", "component:hvac"],
    });
    expect(kept.selectedKeys).toBeUndefined();
    expect(kept.items.map((i) => i.key)).toEqual([
      "goal:sell_records",
      "component:hvac",
      "seasonal:gutters",
      "component:roof",
    ]);
  });
});
