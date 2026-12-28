import { PRIMARY_SYSTEMS } from "@/lib/home-score";
import {
  APPROX_YEAR_NOTE,
  LIFESPANS,
  type ServiceLogLike,
  type TimelineItem,
} from "@/lib/maintenance-rules";

/** What SuCasa has on file for a system, which decides the question asked. */
export type ReviewCase = "unknown" | "permit" | "logged";
/**
 * `confirm_year` records information the homeowner confirmed; only `replaced`
 * is an actual replacement (completed maintenance).
 */
export type ReviewAnswer = "still_current" | "confirm_year" | "replaced" | "not_sure" | "skip";

export function reviewCase(item: TimelineItem): ReviewCase {
  return item.source === "logged" ? "logged" : item.source === "permit" ? "permit" : "unknown";
}

/** Fixed order (never re-sorted by age), starting at the system the homeowner opened. */
export function reviewOrder(start: string): string[] {
  const keys = LIFESPANS.map((l) => l.key);
  const at = keys.indexOf(start);
  return at <= 0 ? keys : [...keys.slice(at), ...keys.slice(0, at)];
}

/**
 * Systems asked about: confirmed ones, and ones the homeowner already answered
 * "I don't know" for (`unknown`, whatever is on record for them), are not asked
 * again unless opened directly — which is how an answer is changed later.
 */
export function reviewQueue(
  start: string,
  items: TimelineItem[],
  unknown: readonly string[] = [],
): string[] {
  return reviewOrder(start).filter((key) => {
    if (key !== start && !PRIMARY_SYSTEMS.includes(key)) return false;
    const item = items.find((i) => i.key === key);
    if (!item) return false;
    if (key === start) return true;
    return !item.confirmed && !unknown.includes(key);
  });
}

export type ReviewSave = {
  componentKey: string;
  action: "replaced" | "confirmed";
  installedYear: number | null;
  servicedOn: string | null;
  brand: string | null;
  model: string | null;
  warrantyYears: number | null;
  provider: string | null;
  notes: string | null;
};

export type ReviewOutcome =
  | { kind: "none" }
  | { kind: "same" }
  /** A permit's issue year is not the installation year until the homeowner says so. */
  | { kind: "ask_year"; suggested: number | null }
  | { kind: "invalid"; reason: "range" | "after"; year: number }
  | { kind: "save"; data: ReviewSave };

const blank = { servicedOn: null, brand: null, model: null, warrantyYears: null, provider: null };

/**
 * "Not sure" and Skip save nothing. A confirmation is saved as `confirmed`
 * (never completed maintenance); only "Replaced since" saves `replaced`.
 * `prior` is the entry currently on record, carried over unchanged by "Still current".
 */
export function reviewOutcome(
  item: TimelineItem,
  answer: ReviewAnswer,
  year: number | null,
  nowYear: number,
  prior?: ServiceLogLike | null,
): ReviewOutcome {
  if (answer === "not_sure" || answer === "skip") return { kind: "none" };
  const kind = reviewCase(item);

  if (answer === "still_current") {
    if (kind === "unknown") return { kind: "none" };
    if (kind === "permit") {
      const y = item.permit?.date ? item.installedYear : null;
      return { kind: "ask_year", suggested: y };
    }
    if (item.confirmed) return { kind: "same" };
    // Same year, same approximate marker, same details: the age is not reset.
    return {
      kind: "save",
      data: {
        componentKey: item.key,
        action: "confirmed",
        installedYear: prior ? (prior.installedYear ?? null) : item.installedYear,
        servicedOn: prior?.servicedOn ?? null,
        brand: prior?.brand ?? null,
        model: prior?.model ?? null,
        warrantyYears: prior?.warrantyYears ?? null,
        provider: prior?.provider ?? null,
        notes: prior?.notes ?? (item.approximate ? APPROX_YEAR_NOTE : null),
      },
    };
  }

  if (year == null || !Number.isInteger(year) || year < 1900 || year > nowYear) {
    return { kind: "invalid", reason: "range", year: nowYear };
  }

  if (answer === "confirm_year") {
    if (kind === "logged") return { kind: "none" };
    const permit = kind === "permit" ? item.permit : null;
    const notes = permit
      ? `${APPROX_YEAR_NOTE} · Permit record: ${permit.date?.slice(0, 10) ?? "no date"} · ${permit.scope?.trim() || "no scope"}`
      : APPROX_YEAR_NOTE;
    return {
      kind: "save",
      data: {
        componentKey: item.key,
        action: "confirmed",
        installedYear: year,
        ...blank,
        notes: notes.slice(0, 500),
      },
    };
  }

  const recorded = kind === "unknown" ? null : item.installedYear;
  if (kind === "logged" && recorded === year) return { kind: "same" };
  // "Replaced since" must be later than the record it replaces.
  if (recorded != null && year < recorded)
    return { kind: "invalid", reason: "after", year: recorded };
  return {
    kind: "save",
    data: {
      componentKey: item.key,
      action: "replaced",
      installedYear: year,
      ...blank,
      notes: APPROX_YEAR_NOTE,
    },
  };
}

/** Completion never promises a finished Home Profile or confirmed unknown ages. */
export function reviewCompletion(deferred: number, unknown: number) {
  return {
    title: deferred > 0 ? "qw.deferred_title" : "qw.review_done",
    body: deferred > 0 ? "qw.deferred_body" : unknown > 0 ? "qw.unknown_body" : "qw.review_done_body",
  } as const;
}
