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
): FirstRunActionSuggestion[] {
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

export function isGoalActionKey(key: string): boolean {
  return key.startsWith("goal:");
}
