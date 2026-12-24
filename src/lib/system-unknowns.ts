import { LIFESPANS } from "@/lib/maintenance-rules";

/**
 * Systems whose age the homeowner said they do not know, kept per home in the
 * owner's own `home_memory` row (`detail.byProperty[propertyKey]`) so the question
 * is not asked again on any device and never follows the account to another home.
 * It is an answer, not a fact about the system: it never sets an age, a status or
 * a task, and it leaves a permit or estimated year on record exactly as it was.
 */
export const SYSTEM_UNKNOWNS_KEY = "fact:system-age-unknown";

type Detail = { byProperty: Record<string, string[]> };

function validKeys(keys: unknown): string[] {
  if (!Array.isArray(keys)) return [];
  const valid = new Set(LIFESPANS.map((l) => l.key));
  return [...new Set(keys.filter((k): k is string => typeof k === "string" && valid.has(k)))];
}

/** Answers saved before homes were told apart belong to the home on the account at first read. */
function byProperty(detail: unknown, propertyKey: string): Record<string, string[]> {
  const d = detail as { keys?: unknown; byProperty?: unknown } | null;
  if (d?.byProperty && typeof d.byProperty === "object") return d.byProperty as Record<string, string[]>;
  const legacy = validKeys(d?.keys);
  return legacy.length > 0 ? { [propertyKey]: legacy } : {};
}

export function parseSystemUnknowns(detail: unknown, propertyKey: string | null): string[] {
  if (!propertyKey) return [];
  return validKeys(byProperty(detail, propertyKey)[propertyKey]);
}

/** The stored answers with one system added or removed for one home; other homes are untouched. */
export function withSystemUnknown(detail: unknown, propertyKey: string, componentKey: string, unknown: boolean): Detail {
  const all = byProperty(detail, propertyKey);
  const current = validKeys(all[propertyKey]).filter((key) => key !== componentKey);
  return { byProperty: { ...all, [propertyKey]: validKeys(unknown ? [...current, componentKey] : current) } };
}
