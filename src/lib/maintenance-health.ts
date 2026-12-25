/**
 * Maintenance ring on Home: completion of obligations that have actually come due.
 *
 * Counted: recurring care tasks and systems with a known age that are past their
 * expected life. Future tasks, dismissed tasks, financial reviews, confirmations
 * and systems aged only from the build year are never counted. A task with no
 * recorded date has no schedule, so it is left out rather than called overdue.
 * Pure: reads only the service history, the timeline and the planner checklist.
 */
import type { ServiceLogLike, TimelineItem } from "@/lib/maintenance-rules";
import { SEASONAL_PREFIX, SEASONAL_TASKS, buildSeasonalTasks } from "@/lib/seasonal-tasks";

export type MaintenanceHealth =
  | { kind: "share"; share: number; completed: number; due: number }
  | { kind: "up_to_date" }
  | { kind: "needs_review" };

type LogEntry = ServiceLogLike & { createdAt?: string | null };

export function maintenanceHealth(input: {
  serviceLog: LogEntry[];
  timeline: TimelineItem[];
  state: Record<string, "done" | "dismissed">;
  now?: Date;
}): MaintenanceHealth {
  const { timeline, state, now = new Date() } = input;
  // A confirmation records what the homeowner knows, not work that was done.
  const work = input.serviceLog.filter((entry) => entry.action !== "confirmed");
  const today = now.toISOString().slice(0, 10);
  const from = new Date(now);
  from.setFullYear(from.getFullYear() - 1);
  const windowStart = from.toISOString().slice(0, 10);
  /** One completion per task and day, inside the past 12 months. */
  const completedDays = (key: string, date: (entry: LogEntry) => string | null | undefined) =>
    new Set(
      work
        .filter((entry) => entry.componentKey === key)
        .map((entry) => date(entry)?.slice(0, 10))
        .filter((day): day is string => !!day && day >= windowStart && day <= today),
    ).size;

  let completed = 0;
  let open = 0;
  let known = false;

  const seasonal = buildSeasonalTasks(work, now);
  for (const rule of SEASONAL_TASKS) {
    const key = `${SEASONAL_PREFIX}${rule.key}`;
    if (state[key] === "dismissed") continue;
    const task = seasonal.find((item) => item.key === rule.key);
    completed += completedDays(key, (entry) => entry.servicedOn ?? entry.createdAt);
    if (task?.lastDone) known = true;
    // The checklist has no date: it settles the occurrence that is open now (or the
    // first one). When history already settled it, it is the same completion.
    const outstanding = task?.lastDone ? task.due : null;
    if (state[key] === "done") {
      if (outstanding !== false) {
        completed += 1;
        known = true;
      }
    } else if (outstanding) {
      open += 1;
    }
  }

  for (const item of timeline) {
    if (item.source === "year_built") continue;
    const key = `component:${item.key}`;
    if (state[key] === "dismissed") continue;
    // An installation year (including a permit or confirmation) is information,
    // not maintenance history. Only dated work establishes history here.
    if (work.some((entry) => entry.componentKey === item.key &&
      entry.servicedOn && entry.servicedOn.slice(0, 10) <= today)) known = true;
    // Recording today that a system was replaced years ago is not work done this year.
    const logged = completedDays(item.key, (entry) => entry.servicedOn);
    completed += logged;
    if (item.status !== "overdue") continue;
    if (state[key] === "done") completed += logged > 0 ? 0 : 1;
    else open += 1;
  }

  const due = completed + open;
  if (due > 0) return { kind: "share", share: completed / due, completed, due };
  return known ? { kind: "up_to_date" } : { kind: "needs_review" };
}
