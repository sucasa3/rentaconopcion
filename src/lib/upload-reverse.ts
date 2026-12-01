import { buildReverseInput, REVERSE_MAX_ITEM_COST_CENTS, type ReversePersonSummary } from "./batchdata-reverse";
import { addressKey } from "./upload-intake";

export const REVERSE_UPLOAD_TEST_USERS = [
  "4809cf48-c396-410d-8c54-ff617dacc91c",
  "d2526522-d77e-4257-a0a7-7936ce92bcd5",
] as const;

export function uploadReverseEnabled(userId: string, enabled?: string, mixedUsers?: string): boolean {
  return enabled === "true" && REVERSE_UPLOAD_TEST_USERS.some((id) => id === userId)
    && (mixedUsers ?? "").split(/[\s,;]+/).includes(userId);
}

export function uploadReverseInput(payload: { phone?: string | null; email?: string | null }) {
  const input = buildReverseInput({ ...payload, requestId: "validation" });
  if (!input.ok) return input;
  // Fixtures and reserved NANP numbers must never reach a paid service.
  if (input.email?.endsWith(".invalid") || (input.phone && /^\d{3}55501\d{2}$/.test(input.phone))) {
    return { ok: false as const, reason: "Test-only contact details — use local fixtures, not a paid search." };
  }
  return input;
}

export function reverseBatchCeiling(count: number) {
  if (!Number.isInteger(count) || count < 1 || count > 10) throw new Error("Select between 1 and 10 contacts.");
  return { maxLookups: count, maxCostCents: count * REVERSE_MAX_ITEM_COST_CENTS };
}

/** Mailing/contact addresses are evidence only, never proposed owned homes. */
export function reversePropertyCandidates(persons: ReversePersonSummary[]) {
  const seen = new Set<string>();
  return persons.flatMap((p, personIndex) => {
    const prop = p.property;
    if (!prop?.street || !prop.zip || p.propertyOwner !== true) return [];
    const key = addressKey({ address: prop.street, city: prop.city, state: prop.state, zip: prop.zip });
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [{ personIndex, personName: p.fullName, key, address: prop.street, city: prop.city, state: prop.state, zip: prop.zip }];
  });
}

const digits10 = (v: string) => v.replace(/\D/g, "").slice(-10);

/**
 * When a contact supplied both phone and email, a returned person whose own
 * listed contact details contradict either one (or two people split the phone
 * and the email) is a conflict: hold for review, never auto-confirm.
 */
export function reverseContactConflict(
  persons: ReversePersonSummary[],
  input: { phone?: string | null; email?: string | null },
): string | null {
  if (!input.phone || !input.email || !persons.length) return null;
  const phone = digits10(input.phone);
  const email = input.email.trim().toLowerCase();
  const hasPhone = (p: ReversePersonSummary) => p.phones.some((x) => digits10(x.number) === phone);
  const hasEmail = (p: ReversePersonSummary) => p.emails.some((x) => x.trim().toLowerCase() === email);
  const phoneOwners = persons.filter(hasPhone);
  const emailOwners = persons.filter(hasEmail);
  if (phoneOwners.length && emailOwners.length && !persons.some((p) => hasPhone(p) && hasEmail(p))) {
    return "The phone and the email point to different people. Held for review; nothing was confirmed.";
  }
  const contradicts = persons.some((p) => (p.phones.length > 0 && !hasPhone(p) && hasEmail(p))
    || (p.emails.length > 0 && !hasEmail(p) && hasPhone(p)));
  if (contradicts) {
    return "Only one of the phone or email belongs to the matched person. Held for review; nothing was confirmed.";
  }
  return null;
}

/** Apply conflict review on top of the provider classification. */
export function withConflictReview<T extends { status: string; persons: ReversePersonSummary[]; reviewReason: string | null }>(
  result: T, input: { phone?: string | null; email?: string | null },
): T & { conflict: boolean } {
  const reason = result.status === "matched" || result.status === "needs_review" ? reverseContactConflict(result.persons, input) : null;
  if (!reason) return { ...result, conflict: false };
  return { ...result, status: "needs_review", reviewReason: reason, conflict: true };
}

/** Search outcomes that are final. Anything else (reserved, pending, provider error…) is held and blocks a new search. */
export const REVERSE_SETTLED_STATUSES = ["no_match", "matched", "needs_review"];

export type ReverseSearchPlan =
  | { ok: true; phone?: string; email?: string; corrected: boolean }
  | { ok: false; code: "already_searched" | "unresolved"; reason: string };

/**
 * Decides exactly which identifiers a paid search may send for one retained contact.
 * - Never searched: both identifiers go together, unless either was already searched in the workspace.
 * - Searched before (e.g. after a correction): only identifiers that were never searched — on this
 *   contact or anywhere in the workspace — may be sent. A new phone/email combination made of
 *   already-searched identifiers does not qualify, and an unresolved earlier search blocks everything.
 */
export function reverseSearchPlan(
  input: { phone?: string | undefined; email?: string | undefined },
  own: { status: string; input_phone: string | null; input_email: string | null }[],
  elsewhere: { phone: boolean; email: boolean },
): ReverseSearchPlan {
  const pick = (phone?: string, email?: string) => ({ ...(phone ? { phone } : {}), ...(email ? { email } : {}) });
  if (!own.length) {
    if (elsewhere.phone || elsewhere.email) return { ok: false, code: "already_searched", reason: "Previously searched — no repeat paid search" };
    return { ok: true, ...pick(input.phone, input.email), corrected: false };
  }
  if (own.some((s) => !REVERSE_SETTLED_STATUSES.includes(s.status))) {
    return { ok: false, code: "unresolved", reason: "An earlier search is still held — no new search" };
  }
  const phone = input.phone && !elsewhere.phone && !own.some((s) => s.input_phone === input.phone) ? input.phone : undefined;
  const email = input.email && !elsewhere.email && !own.some((s) => s.input_email === input.email) ? input.email : undefined;
  if (!phone && !email) {
    return { ok: false, code: "already_searched", reason: "Already searched — a new search needs a phone or email that has never been searched" };
  }
  return { ok: true, ...pick(phone, email), corrected: true };
}
