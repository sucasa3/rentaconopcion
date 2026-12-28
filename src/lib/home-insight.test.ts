import { describe, expect, it } from "vitest";
import { homeInsights, insightSeenKey, pickInsight, type InsightInput } from "./home-insight";
import { computeHomeScore } from "./home-score";
import type { TimelineItem } from "./maintenance-rules";

const NOW = new Date("2026-12-18T04:00:00Z");
const sys = (key: string, source: string, status = "healthy") => ({ key, source, status });
const base: InsightInput = {
  now: NOW,
  goals: [],
  highFindings: 0,
  systems: [],
  savedPriority: null,
  money: null,
  benchmarkRate: null,
  sale: null,
  tax: null,
};
const money = (patch: Partial<NonNullable<InsightInput["money"]>>): InsightInput["money"] => ({
  equityState: "unknown", debtRecord: "missing", value: 500_000, valueSource: "records", balance: null, rate: null, rateSource: null, amortization: null, ...patch,
});

describe("home insight", () => {
  it("stops inviting a review once every unconfirmed system was answered \"I don't know\"", () => {
    const systems = [sys("roof", "year_built", "overdue"), sys("hvac", "year_built")];
    expect(pickInsight({ ...base, systems })).toMatchObject({ id: "systems" });
    expect(pickInsight({ ...base, systems, declined: ["roof"] })).toMatchObject({ id: "systems" });
    expect(pickInsight({ ...base, systems, declined: ["roof", "hvac"] })).toBeNull();
    // A documented concern still leads.
    expect(pickInsight({ ...base, systems, declined: ["roof", "hvac"], highFindings: 1 })).toMatchObject({ id: "finding", kind: "attention" });
  });

  it("leads with an urgent inspection finding, which never rests", () => {
    const input = { ...base, highFindings: 1, savedPriority: { key: "goal:ask_plan" }, seen: { finding: NOW.getTime() } };
    expect(pickInsight(input)).toMatchObject({ id: "finding", kind: "attention" });
  });

  it("then maintenance on a system whose age is on record, never one dated only by the build year", () => {
    expect(pickInsight({ ...base, systems: [sys("roof", "year_built", "overdue"), sys("water_heater", "logged", "due_soon")] })).toMatchObject({
      id: "system:water_heater", kind: "coming_up",
    });
    expect(homeInsights({ ...base, systems: [sys("roof", "year_built", "overdue")] }).some((i) => i.kind === "coming_up")).toBe(false);
  });

  it("then the saved priority, then opportunities, discoveries and confirmations", () => {
    const input: InsightInput = {
      ...base,
      systems: [sys("hvac", "logged"), sys("water_heater", "logged"), sys("roof", "year_built"), sys("electrical", "year_built")],
      savedPriority: { key: "goal:ask_plan" },
      money: money({ equityState: "if_paid_off", debtRecord: "none_found", value: 629_032 }),
      sale: { amount: 200_000, date: "2011-07-27" },
      tax: { marketTotal: 585_000, taxYear: 2025, taxAmount: 6112 },
    };
    expect(homeInsights(input).map((i) => `${i.kind}:${i.id}`)).toEqual([
      "for_you:priority:goal:ask_plan", "opportunity:equity", "discovery:sale", "discovery:tax", "for_you:score",
    ]);
    expect(homeInsights(input).find((i) => i.id === "equity")).toMatchObject({ body: "insight.equity.body_none_found", action: { type: "finances", step: "paid_off" } });
    expect(homeInsights(input).find((i) => i.id === "sale")?.vars).toEqual({ amount: 200_000, year: 2011, market: 585_000, taxYear: 2025 });
    expect(homeInsights(input).find((i) => i.id === "score")?.systems).toEqual(["roof", "electrical"]);
  });

  it("changes with the homeowner's goals", () => {
    const input: InsightInput = {
      ...base,
      systems: [sys("hvac", "logged"), sys("roof", "year_built")],
      money: money({ equityState: "known", debtRecord: "open", balance: 106_337, rate: 3.41, rateSource: "records" }),
      benchmarkRate: 6.5,
      tax: { marketTotal: null, taxYear: 2025, taxAmount: 4979 },
    };
    expect(pickInsight({ ...input, goals: ["build_wealth"] })).toMatchObject({ id: "rental", kind: "opportunity", vars: { rate: "3.41" } });
    expect(pickInsight({ ...input, goals: ["improve_home"] })).toMatchObject({ id: "score", kind: "for_you" });
    expect(pickInsight({ ...input, goals: ["reduce_expenses"] })).toMatchObject({ id: "tax", kind: "discovery" });
  });

  it("lets the next insight appear once a button was used, and shows nothing it cannot support", () => {
    const input: InsightInput = { ...base, money: money({}), sale: { amount: 200_000, date: "2011-07-27" }, tax: { marketTotal: 585_000, taxYear: 2025, taxAmount: null } };
    expect(pickInsight(input)?.id).toBe("equity");
    expect(pickInsight({ ...input, seen: { equity: NOW.getTime() - 86_400_000 } })?.id).toBe("sale");
    expect(pickInsight({ ...input, seen: { equity: NOW.getTime() - 8 * 86_400_000 } })?.id).toBe("equity");
    // A nominal transfer is not a purchase price; no value means no equity invitation.
    expect(homeInsights({ ...base, money: money({ value: 182_796 }), sale: { amount: 10_770, date: "2024-08-08" }, tax: { marketTotal: 170_000, taxYear: 2026, taxAmount: null } }).map((i) => i.id)).toEqual(["equity"]);
    expect(pickInsight(base)).toBeNull();
  });
});

describe("preliminary Home Score", () => {
  const item = (key: string, source: TimelineItem["source"], yearsLeft: number): TimelineItem => ({
    key, label: key, category: key, installedYear: 2000, expectedYear: 2020, yearsLeft, source,
    status: yearsLeft < 0 ? "overdue" : yearsLeft <= 2 ? "due_soon" : "healthy",
  });
  const timeline = [item("hvac", "logged", 13), item("water_heater", "logged", 8), item("roof", "year_built", -7), item("electrical", "year_built", -2)];

  it("does not treat a build-year age as an overdue system on homeowner screens", () => {
    const homeowner = computeHomeScore({ timeline, hasAddress: true, assumedAges: "neutral" });
    const professional = computeHomeScore({ timeline, hasAddress: true });
    expect(homeowner.breakdown[0]?.earned).toBe(53); // (1 + 1 + 0.75 + 0.75) / 4 × 60
    expect(homeowner.score).toBeGreaterThan(professional.score);
    expect(homeowner.explain).toMatchObject({ known: 2, toConfirm: 2, assumedPenalty: true });
  });

  it("can go down as well as up once the real age is known", () => {
    const confirmedOld = computeHomeScore({ timeline: timeline.map((i) => (i.key === "roof" ? { ...i, source: "logged" as const } : i)), hasAddress: true, assumedAges: "neutral" });
    const confirmedNew = computeHomeScore({ timeline: timeline.map((i) => (i.key === "roof" ? item("roof", "logged", 20) : i)), hasAddress: true, assumedAges: "neutral" });
    const before = computeHomeScore({ timeline, hasAddress: true, assumedAges: "neutral" }).score;
    expect(confirmedOld.score).toBeLessThan(before);
    expect(confirmedNew.score).toBeGreaterThan(before);
  });

  it("keeps full credit for a young home and leaves professional scoring unchanged", () => {
    const young = [item("roof", "year_built", 20), item("hvac", "year_built", 10)];
    expect(computeHomeScore({ timeline: young, assumedAges: "neutral" }).score).toBe(computeHomeScore({ timeline: young }).score);
  });
});

it("asks for the balance rather than repeating paid-off confirmation after a no answer", () => {
  expect(homeInsights({...base,money:money({equityState:"unknown",debtRecord:"none_found"})}).find(i=>i.id==="equity"))
    .toMatchObject({action:{type:"finances",step:"property_debt"},body:"insight.equity.body_unknown"});
});

 it("lists only unresolved systems, never a roof just confirmed or updated", () => {
   const systems = [{...sys("roof", "logged"), confirmed: true}, sys("hvac", "permit"), sys("electrical", "year_built")];
   expect(homeInsights({...base, systems, declined:["electrical"]}).find(i=>i.id==="score")?.systems).toEqual(["hvac"]);
   expect(homeInsights({...base, systems:[sys("roof","logged")]})).toEqual([]);
 });
 it("keeps device recommendation history separate for each property and user", () => {
   expect(insightSeenKey("a", "1 Test St, Miami, FL 33101")).not.toBe(insightSeenKey("a", "2 Test St, Miami, FL 33101"));
   expect(insightSeenKey("a", "1 Test St, Miami, FL 33101")).not.toBe(insightSeenKey("b", "1 Test St, Miami, FL 33101"));
   expect(insightSeenKey("a", null)).toBeNull();
   expect(insightSeenKey("a", "1 Test St, Miami, FL 33101")).toBe(insightSeenKey("a", "1 TEST ST. Miami FL 33101"));
 });
