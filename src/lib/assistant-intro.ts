import type { TranslationKey } from "@/lib/i18n";
import type { FirstRunGoal } from "@/lib/first-run";
import { priorityAction } from "@/lib/priority-prompts";

type T = (key: TranslationKey, vars?: Record<string, string | number>) => string;

export interface AssistantIntroInput {
  firstName: string | null;
  goals: readonly FirstRunGoal[];
  /** the homeowner's next unfinished saved priority */
  priority: { key: string; title: string; actionPath?: "/money" | "/documents" | "/assistant" } | null;
  /** already formatted; null when the figure is unknown or withheld */
  value: string | null;
  equity: string | null;
  /** the four main systems as the Home screen shows them */
  systems: readonly { key: string; status: string; source: string }[];
}

/**
 * The assistant's opening, built from what is already loaded: fixed wording,
 * no model call. A fact that is not on record is left out, never guessed.
 */
export function assistantIntro(input: AssistantIntroInput, t: T): { greeting: string; lines: string[]; questions: string[] } {
  const { goals, priority, value, equity, systems } = input;
  const systemName = (key: string) => t(`care.system.${key}` as TranslationKey).toLowerCase();
  const pending = systems.filter((s) => s.source === "year_built").length;
  const due = systems.find((s) => s.source !== "year_built" && (s.status === "overdue" || s.status === "due_soon"));

  const lines: string[] = [];
  if (value && equity) lines.push(t("assistant.intro.value_equity", { value, equity }));
  else if (value) lines.push(t("assistant.intro.value_only", { value }));
  if (goals.length) {
    lines.push(t("assistant.intro.goals", { goals: goals.slice(0, 2).map((g) => t(`fr.goal.${g}` as TranslationKey)).join(" · ") }));
  }
  if (priority) lines.push(t("assistant.intro.priority", { title: priority.title }));
  if (pending > 0) lines.push(t(pending === 1 ? "assistant.intro.systems_pending_one" : "assistant.intro.systems_pending", { count: pending }));
  else if (due) lines.push(t("assistant.intro.system_due", { system: systemName(due.key) }));

  const questions: string[] = [];
  const add = (q: string) => {
    if (questions.length < 3 && !questions.includes(q)) questions.push(q);
  };
  if (priority) {
    const action = priorityAction(priority.key, priority.actionPath);
    add(action?.question ? t(action.question) : t("assistant.q.priority", { title: priority.title }));
  }
  if (equity) add(t("assistant.q.equity"));
  else if (value) add(t("assistant.q.value"));
  if (due) add(t("assistant.q.system", { system: systemName(due.key) }));
  else if (pending > 0) add(t("assistant.q.confirm"));
  if (goals.includes("reduce_expenses")) add(t("assistant.q.costs"));
  if (goals.includes("improve_home")) add(t("assistant.q.improve"));
  add(t("assistant.q.next"));

  return {
    greeting: input.firstName ? t("assistant.intro.hi", { name: input.firstName }) : t("assistant.intro.hi_plain"),
    lines,
    questions,
  };
}
