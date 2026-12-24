/**
 * Homeowner "first 2 minutes" rules. Pure and deterministic: every discovery,
 * question and plan pick is derived from the shared Home Record and the plan
 * `buildHomePlan` already produced — nothing here estimates, fetches or calls a model.
 */
import type { HomeRecord } from "@/lib/home-record";
import type { HomePlan, PlanItem } from "@/lib/home-plan";

export const FIRST_RUN_GOALS = [
  "reduce_expenses",
  "improve_home",
  "build_wealth",
  "buy_property",
  "prepare_to_move",
  "protect_investment",
  "stay_ahead_maintenance",
  "explore_options",
] as const;
export type FirstRunGoal = (typeof FIRST_RUN_GOALS)[number];

/**
 * The six answers offered today, in order. They reuse existing identifiers, so
 * goals saved earlier (including the two no longer offered) keep working.
 */
export const FIRST_RUN_GOAL_OPTIONS: readonly FirstRunGoal[] = [
  "improve_home",
  "reduce_expenses",
  "prepare_to_move",
  "build_wealth",
  "protect_investment",
  "explore_options",
];

export type DiscoveryId =
  | "systems_due"
  | "equity"
  | "findings"
  | "value"
  | "plan_cost"
  | "home_age"
  | "no_docs";

export type Discovery = {
  id: DiscoveryId;
  /** Raw record values; the screen formats money and translates system names. */
  vars: Record<string, string | number>;
  systemKeys?: string[];
};

const RELEVANCE: Record<DiscoveryId, { base: number; goals: FirstRunGoal[] }> = {
  systems_due: {
    base: 6,
    goals: ["stay_ahead_maintenance", "protect_investment", "reduce_expenses", "prepare_to_move"],
  },
  equity: { base: 5, goals: ["build_wealth", "buy_property", "improve_home", "explore_options"] },
  findings: { base: 4, goals: ["protect_investment", "prepare_to_move", "stay_ahead_maintenance"] },
  value: { base: 3, goals: ["build_wealth", "prepare_to_move", "explore_options", "buy_property"] },
  plan_cost: { base: 2, goals: ["reduce_expenses", "stay_ahead_maintenance"] },
  home_age: { base: 1, goals: ["improve_home", "protect_investment", "stay_ahead_maintenance"] },
  no_docs: { base: 0, goals: ["protect_investment"] },
};

/** Up to three discoveries. A fact that is not on record is never shown. */
export function pickDiscoveries(
  record: HomeRecord,
  plan: HomePlan | null,
  goals: readonly FirstRunGoal[],
  now: Date = new Date(),
): Discovery[] {
  const found: Discovery[] = [];
  // Only systems whose age is on record: an age assumed from the build year is not a concern.
  const due = [...record.physical.overdue, ...record.physical.dueSoon].filter((i) => i.source !== "year_built");
  if (due.length > 0) {
    found.push({
      id: "systems_due",
      vars: { count: due.length },
      systemKeys: due.slice(0, 2).map((d) => d.key),
    });
  }
  const equity = record.financial.equityDollars;
  if (equity != null && equity > 0) found.push({ id: "equity", vars: { amount: equity } });
  if (record.physical.openFindings > 0) {
    found.push({ id: "findings", vars: { count: record.physical.openFindings } });
  }
  const value = record.financial.value.value;
  if (value != null && value > 0) found.push({ id: "value", vars: { amount: value } });
  const priced = plan?.next90Days.find((i) => i.costBand && i.costBand.high > 0);
  if (priced?.costBand) {
    found.push({
      id: "plan_cost",
      vars: { title: priced.title, low: priced.costBand.low, high: priced.costBand.high },
    });
  }
  const built = record.property.yearBuilt;
  if (built != null && built <= now.getFullYear()) {
    found.push({ id: "home_age", vars: { year: built, age: now.getFullYear() - built } });
  }
  if (record.property.address && record.physical.documentCount === 0) {
    found.push({ id: "no_docs", vars: {} });
  }

  const score = (d: Discovery) => {
    const r = RELEVANCE[d.id];
    return r.base + 10 * r.goals.filter((g) => goals.includes(g)).length;
  };
  return found.sort((a, b) => score(b) - score(a)).slice(0, 3);
}

export type ConfirmQuestion = { componentKey: string; label: string; estimatedYear: number };

/**
 * Up to two checks, only for systems whose age is an estimate (never one the
 * homeowner already logged) and that the plan treats as due.
 */
export function pickQuestions(record: HomeRecord): ConfirmQuestion[] {
  return [...record.physical.overdue, ...record.physical.dueSoon]
    .filter((i) => i.source !== "logged")
    .slice(0, 2)
    .map((i) => ({ componentKey: i.key, label: i.label, estimatedYear: i.installedYear }));
}

const GOAL_SOURCE_BOOST: Partial<Record<FirstRunGoal, PlanItem["source"][]>> = {
  stay_ahead_maintenance: ["seasonal", "component"],
  reduce_expenses: ["seasonal"],
  protect_investment: ["finding", "component"],
  prepare_to_move: ["finding"],
  improve_home: ["component"],
  build_wealth: ["component"],
};

/** The three to five plan items to lead with; the saved plan keeps every item. */
export function pickPlanItems(plan: HomePlan, goals: readonly FirstRunGoal[]): PlanItem[] {
  const horizon = { next90Days: 30, next12Months: 20, next3to5Years: 10 } as const;
  const urgency = { high: 3, medium: 2, low: 1 } as const;
  const boost = (item: PlanItem) =>
    goals.filter((g) => GOAL_SOURCE_BOOST[g]?.includes(item.source)).length * 4;
  const all = [...plan.next90Days, ...plan.next12Months, ...plan.next3to5Years];
  return all
    .map((item, i) => ({ item, i, s: horizon[item.horizon] + urgency[item.urgency] + boost(item) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, 5)
    .map((x) => x.item);
}

// --------------------------------------------------------------------------
// This device's memory of the walkthrough (goals never leave the browser).
// --------------------------------------------------------------------------
export type FirstRunState = { goals: FirstRunGoal[]; completedAt: string | null; seenAt: string };

const key = (userId: string) => `sucasa.first_run.${userId}`;

export function readFirstRun(userId: string): FirstRunState | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key(userId)) ?? "null") as
      | Partial<FirstRunState>
      | null;
    if (!parsed?.seenAt) return null;
    const goals = (Array.isArray(parsed.goals) ? parsed.goals : []).filter((g): g is FirstRunGoal =>
      (FIRST_RUN_GOALS as readonly string[]).includes(g),
    );
    return { goals, completedAt: parsed.completedAt ?? null, seenAt: parsed.seenAt };
  } catch {
    return null;
  }
}

export function writeFirstRun(userId: string, goals: FirstRunGoal[], completed: boolean) {
  if (typeof window === "undefined") return;
  try {
    const now = new Date().toISOString();
    const prior = readFirstRun(userId);
    const state: FirstRunState = {
      goals,
      completedAt: completed ? now : (prior?.completedAt ?? null),
      seenAt: now,
    };
    window.localStorage.setItem(key(userId), JSON.stringify(state));
  } catch {
    /* storage unavailable — the walkthrough simply offers itself again */
  }
}
