import { z } from "zod";
import { followUpDateToDueAt } from "./post-call";
import { OUTCOME_STAGES } from "./next-best-action";

/** Optional context on the existing outcome writers. Other surfaces keep their cadence. */
export const discoveryOptions = z.object({
  date: z.string().date().optional(),
  timezone: z.string().min(1).max(64),
});

export function canSetReminder(stage: string) {
  return stage === "talked" || stage === "no_answer";
}

export function discoveryReminder(stage: string, options: z.infer<typeof discoveryOptions>) {
  if (!OUTCOME_STAGES.some((s) => s === stage)) throw new Error("Choose a supported outcome.");
  if (!options.date) return null;
  if (!canSetReminder(stage)) throw new Error("This outcome cannot schedule a contact reminder.");
  const dueAt = followUpDateToDueAt(options.date, options.timezone);
  if (!dueAt || Date.parse(dueAt) <= Date.now())
    throw new Error("Choose a future follow-up date within two years.");
  return dueAt;
}
