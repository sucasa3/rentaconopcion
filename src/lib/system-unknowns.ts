import { LIFESPANS } from "@/lib/maintenance-rules";

/**
 * Systems whose age the homeowner said they do not know. Kept in the owner's own
 * `home_memory` row so the question is not asked again on any device. It is an
 * answer, not a fact about the system: it never sets an age, a status or a task.
 */
export const SYSTEM_UNKNOWNS_KEY = "fact:system-age-unknown";

export function parseSystemUnknowns(detail: unknown): string[] {
  const keys = (detail as { keys?: unknown } | null)?.keys;
  if (!Array.isArray(keys)) return [];
  const valid = new Set(LIFESPANS.map((l) => l.key));
  return [...new Set(keys.filter((k): k is string => typeof k === "string" && valid.has(k)))];
}
