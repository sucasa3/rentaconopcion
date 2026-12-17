import type { TranslationKey } from "@/lib/i18n";

/**
 * Button wording and, for advisor priorities, the question the homeowner sees
 * themselves ask. Keyed by the saved priority's stable key, so wording follows
 * the current language and never depends on text stored with the priority.
 */
export interface PriorityAction {
  label: TranslationKey;
  /** A natural question for SuCasa AI; only for priorities that open the advisor. */
  question?: TranslationKey;
  /** For "Review my {system}" labels. */
  system?: string;
}

const ADVISOR: Record<string, PriorityAction> = {
  "goal:explore_options": { label: "priority.cta.compare", question: "priority.q.compare" },
  "goal:sell_checklist": { label: "priority.cta.sell", question: "priority.q.sell" },
  "goal:rental_checklist": { label: "priority.cta.rent", question: "priority.q.rent" },
  "goal:rental_cashflow": { label: "priority.cta.cashflow", question: "priority.q.cashflow" },
  "goal:ask_plan": { label: "priority.cta.checklist", question: "priority.q.checklist" },
};

const SYSTEMS = new Set(["roof", "hvac", "water_heater", "electrical", "windows", "siding"]);

export function priorityAction(key: string, actionPath?: "/money" | "/documents" | "/assistant"): PriorityAction | null {
  const advisor = ADVISOR[key];
  if (advisor) return advisor;
  if (actionPath === "/assistant") return { label: "care.priorities.continue" };
  if (actionPath === "/money") return { label: "priority.cta.equity" };
  if (actionPath === "/documents") return { label: "priority.cta.records" };
  const system = key.startsWith("component:") ? key.slice("component:".length) : "";
  if (SYSTEMS.has(system)) return { label: "priority.cta.review_system", system };
  return null;
}
