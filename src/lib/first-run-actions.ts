import type { FirstRunGoal } from "@/lib/first-run";
import { pickPlanItems } from "@/lib/first-run";
import type { HomePlan, PlanItem } from "@/lib/home-plan";

export type FirstRunIntent = "sell" | "rent" | null;
export type FirstRunActionPath = "/money" | "/documents" | "/assistant";

export type GoalActionId =
  | "sell_financing"
  | "sell_records"
  | "sell_checklist"
  | "rental_financing"
  | "rental_records"
  | "rental_checklist"
  | "explore_numbers"
  | "explore_records"
  | "explore_options"
  | "review_money"
  | "organize_records"
  | "ask_plan";

export type FirstRunActionSuggestion =
  | { kind: "goal"; id: GoalActionId; key: string; actionPath: FirstRunActionPath }
  | { kind: "plan"; key: string; item: PlanItem };

const goalAction = (id: GoalActionId, actionPath: FirstRunActionPath): FirstRunActionSuggestion => ({
  kind: "goal",
  id,
  key: `goal:${id}`,
  actionPath,
});

const SELL_ACTIONS = [
  goalAction("sell_financing", "/money"),
  goalAction("sell_records", "/documents"),
  goalAction("sell_checklist", "/assistant"),
];
const RENTAL_ACTIONS = [
  goalAction("rental_financing", "/money"),
  goalAction("rental_records", "/documents"),
  goalAction("rental_checklist", "/assistant"),
];
// For a homeowner who is still weighing options: nothing here assumes a
// move date, tenants or a deadline.
const EXPLORE_ACTIONS = [
  goalAction("explore_numbers", "/money"),
  goalAction("explore_records", "/documents"),
  goalAction("explore_options", "/assistant"),
];
const GENERAL_ACTIONS = [
  goalAction("review_money", "/money"),
  goalAction("organize_records", "/documents"),
  goalAction("ask_plan", "/assistant"),
];

/**
 * Exactly three reviewable suggestions. Goal actions use existing SuCasa
 * destinations; plan actions come from the deterministic planner, never AI.
 */
export function proposeFirstRunActions(
  plan: HomePlan | null,
  goals: readonly FirstRunGoal[],
  intent: FirstRunIntent,
  exploring = false,
): FirstRunActionSuggestion[] {
  if (exploring) return EXPLORE_ACTIONS;
  if (intent === "sell") return SELL_ACTIONS;
  if (intent === "rent") return RENTAL_ACTIONS;

  const selected: FirstRunActionSuggestion[] = plan
    ? pickPlanItems(plan, goals)
        .slice(0, 3)
        .map((item) => ({ kind: "plan", key: item.key, item }))
    : [];
  const keys = new Set(selected.map((item) => item.key));
  for (const action of GENERAL_ACTIONS) {
    if (selected.length === 3) break;
    if (!keys.has(action.key)) selected.push(action);
  }
  return selected;
}

/** Typed replies get the same branch as the quick-answer buttons. */
export function detectFirstRunIntent(text: string): Exclude<FirstRunIntent, null> | null {
  const value = text.toLowerCase();
  if (/\b(rent|rental|keep)\b/i.test(value) || /alquil|conservar|mantener/i.test(value)) return "rent";
  if (/\b(sell|selling|sale)\b/i.test(value) || /vender|venta|vendi/i.test(value)) return "sell";
  return null;
}

/** "Just exploring", "not sure yet", "no sé": an answer that commits to nothing. */
export function detectFirstRunUncertainty(text: string): boolean {
  return /explor|not sure|unsure|undecided|don'?t know|haven'?t decided|no idea|maybe|no s[eé]\b|segur[oa]|indecis|quiz[aá]|tal vez|no he decidido/i.test(
    text,
  );
}

export type FirstRunQuestionId =
  | "initial"
  | "move_initial"
  | "sell_followup"
  | "rent_followup"
  | "exploring_followup"
  | "last_followup";

/** Quick answers that belong to each question; none means type an answer. */
export const FIRST_RUN_QUICK_REPLIES: Record<FirstRunQuestionId, readonly string[]> = {
  initial: [],
  move_initial: ["sell", "rent", "exploring"],
  sell_followup: ["within_year", "one_three_years", "exploring"],
  rent_followup: ["rent_soon", "long_term", "exploring"],
  exploring_followup: ["focus_numbers", "focus_home", "focus_records"],
  last_followup: [],
};

/**
 * The question SuCasa asks after an answer, or null to show the plan. The app
 * picks the question (the assistant only acknowledges the answer), so the
 * quick answers always match it and a question is never asked twice.
 */
export function nextFirstRunQuestion(input: {
  answered: FirstRunQuestionId;
  intent: FirstRunIntent;
  uncertain: boolean;
  priorReplies: number;
}): FirstRunQuestionId | null {
  const { answered, intent, uncertain, priorReplies } = input;
  if (priorReplies >= 2 || answered === "exploring_followup" || answered === "last_followup") return null;
  if (uncertain) return "exploring_followup";
  if (answered === "move_initial" || answered === "initial") {
    if (intent === "sell") return "sell_followup";
    if (intent === "rent") return "rent_followup";
  }
  return "last_followup";
}

/** Drops any question the assistant adds; the app supplies the question. */
export function stripQuestions(text: string): string {
  return text
    .split("\n")
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+/)
        .filter((sentence) => !sentence.includes("?"))
        .join(" ")
        .trim(),
    )
    .filter(Boolean)
    .join("\n");
}

export function isGoalActionKey(key: string): boolean {
  return key.startsWith("goal:");
}
