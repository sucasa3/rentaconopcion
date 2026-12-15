import { APPROX_YEAR_NOTE, LIFESPANS, type TimelineItem } from "@/lib/maintenance-rules";

/** What SuCasa has on file for a system, which decides the question asked. */
export type ReviewCase = "unknown" | "permit" | "logged";
export type ReviewAnswer = "still_current" | "replaced" | "not_sure" | "skip";

export function reviewCase(item: TimelineItem): ReviewCase {
  return item.source === "logged" ? "logged" : item.source === "permit" ? "permit" : "unknown";
}

/** Fixed order (never re-sorted by age), starting at the system the homeowner opened. */
export function reviewOrder(start: string): string[] {
  const keys = LIFESPANS.map((l) => l.key);
  const at = keys.indexOf(start);
  return at <= 0 ? keys : [...keys.slice(at), ...keys.slice(0, at)];
}

export type ReviewOutcome =
  | { kind: "none" }
  | { kind: "same"; year: number }
  | { kind: "invalid"; reason: "range" | "after"; year: number }
  | {
      kind: "save";
      data: { componentKey: string; action: "replaced"; installedYear: number; notes: string };
    };

/**
 * Only an explicit year is ever saved. "Still current", "Not sure" and Skip save
 * nothing, so they can never count as completed maintenance.
 */
export function reviewOutcome(
  item: TimelineItem,
  answer: ReviewAnswer,
  year: number | null,
  nowYear: number,
): ReviewOutcome {
  if (answer !== "replaced") return { kind: "none" };
  if (year == null || !Number.isInteger(year) || year < 1900 || year > nowYear) {
    return { kind: "invalid", reason: "range", year: nowYear };
  }
  const recorded = reviewCase(item) === "unknown" ? null : item.installedYear;
  if (item.source === "logged" && recorded === year) return { kind: "same", year };
  // "Replaced since" must be later than the record it replaces.
  if (recorded != null && year < recorded) return { kind: "invalid", reason: "after", year: recorded };
  return {
    kind: "save",
    data: { componentKey: item.key, action: "replaced", installedYear: year, notes: APPROX_YEAR_NOTE },
  };
}
