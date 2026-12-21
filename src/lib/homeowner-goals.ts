/**
 * The homeowner's goals, saved to their own account (their private memory row),
 * so Home and SuCasa AI see the same answer on every device. Pure rules only.
 */
import { FIRST_RUN_GOALS, type FirstRunGoal } from "@/lib/first-run";

export type GoalsStatus = "answered" | "skipped";
export type GoalsRecord = {
  goals: FirstRunGoal[];
  /** null = never asked on any device. */
  status: GoalsStatus | null;
  /** When the walkthrough was finished (not merely closed). */
  completedAt: string | null;
};

export const NO_GOALS: GoalsRecord = { goals: [], status: null, completedAt: null };
export const GOALS_MEMORY_KEY = "goal:homeowner-goals";

export const GOAL_TEXT: Record<FirstRunGoal, string> = {
  reduce_expenses: "reduce monthly expenses",
  improve_home: "increase the home's value",
  build_wealth: "build wealth",
  buy_property: "buy another property",
  prepare_to_move: "prepare to sell or purchase another home",
  protect_investment: "protect and maintain the home",
  stay_ahead_maintenance: "stay ahead of maintenance",
  explore_options: "just exploring",
};

export function cleanGoals(input: unknown): FirstRunGoal[] {
  if (!Array.isArray(input)) return [];
  const known = FIRST_RUN_GOALS as readonly string[];
  return [...new Set(input.filter((g): g is FirstRunGoal => typeof g === "string" && known.includes(g)))];
}

/** Reads the saved row's detail; anything unreadable counts as never asked. */
export function parseGoalsDetail(detail: unknown): GoalsRecord {
  if (!detail || typeof detail !== "object") return NO_GOALS;
  const d = detail as Record<string, unknown>;
  const status = d["status"] === "answered" || d["status"] === "skipped" ? d["status"] : null;
  if (!status) return NO_GOALS;
  const goals = cleanGoals(d["goals"]);
  return {
    goals,
    // A row is "answered" only while it actually holds goals.
    status: goals.length ? "answered" : "skipped",
    completedAt: typeof d["completedAt"] === "string" ? d["completedAt"] : null,
  };
}

/**
 * What to save when the walkthrough closes. Finishing saves exactly what is
 * selected; closing early keeps goals answered before and records a skip only
 * when there is nothing to keep.
 */
export function closeGoals(prior: GoalsRecord, picked: readonly FirstRunGoal[], finished: boolean, now: string): GoalsRecord {
  const chosen = cleanGoals([...picked]);
  const goals = chosen.length || finished ? chosen : prior.goals;
  return {
    goals,
    status: goals.length ? "answered" : "skipped",
    completedAt: finished ? now : prior.completedAt,
  };
}

/** The invitation opens by itself once: never after an answer, a skip, or an existing plan. */
export function shouldInviteGoals(record: GoalsRecord, hasSavedPlan: boolean): boolean {
  return record.status === null && !hasSavedPlan;
}

/** Plain sentence for the saved row, also read by the assistant's memory list. */
export function goalsValueText(record: GoalsRecord): string {
  return record.goals.length ? record.goals.map((g) => GOAL_TEXT[g]).join("; ") : "not shared yet (skipped the question)";
}
