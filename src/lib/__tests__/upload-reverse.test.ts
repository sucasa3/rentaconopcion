import { describe, it, expect, vi } from "vitest";
import { uploadReverseEnabled, uploadReverseInput, reverseBatchCeiling, reversePropertyCandidates, reverseSearchPlan, REVERSE_UPLOAD_TEST_USERS } from "../upload-reverse";
import { classifyReverseItem } from "../batchdata-reverse";
import { dispatchReverseItem } from "../reverse-provider.server";
import { isSuppressed, candidateFor } from "../suppression.server";

describe("agent and lender retained-contact reverse search", () => {
  for (const user of REVERSE_UPLOAD_TEST_USERS) {
    it(`${user}: off by default and limited to both approved accounts`, () => {
      expect(uploadReverseEnabled(user, undefined, REVERSE_UPLOAD_TEST_USERS.join(","))).toBe(false);
      expect(uploadReverseEnabled(user, "true", REVERSE_UPLOAD_TEST_USERS.join(","))).toBe(true);
      expect(uploadReverseEnabled(user, "true", "")).toBe(false);
      expect(uploadReverseEnabled("another-user", "true", "another-user")).toBe(false);
    });
  }
  it("one search reserves 30 cents, not 10; 2 searches reserve 60", () => {
    expect(reverseBatchCeiling(1)).toEqual({ maxLookups: 1, maxCostCents: 30 });
    expect(reverseBatchCeiling(2)).toEqual({ maxLookups: 2, maxCostCents: 60 });
    expect(() => reverseBatchCeiling(11)).toThrow();
  });
  it("retained synthetic contacts cannot cause paid requests", () => {
    expect(uploadReverseInput({ email: "agent-test-email@example.invalid" }).ok).toBe(false);
    expect(uploadReverseInput({ phone: "6785550142" }).ok).toBe(false);
    expect(uploadReverseInput({ phone: "+1 (678) 555-0143" }).ok).toBe(false);
    expect(uploadReverseInput({ email: "person@example.com" }).ok).toBe(true);
  });
  it("phone-only opt-out suppresses equivalent formats before discovery", async () => {
    const record = candidateFor({ phone: "6784441234" });
    const admin = { from: () => ({ select: () => ({ or: () => ({ limit: async () => ({ data: [record], error: null }) }) }) }) };
    // Database register names are snake_case.
    const actual = { from: () => ({ select: () => ({ or: () => ({ limit: async () => ({
      data: [{ phone_hmac: record.phoneHmac, email_hmac: null, address_hmac: null }], error: null,
    }) }) }) }) };
    for (const phone of ["6784441234", "678-444-1234", "+1 (678) 444-1234", "16784441234"]) {
      expect(await isSuppressed(actual, { phone })).toBe(true);
    }
    expect(await isSuppressed(actual, { phone: "6784441235" })).toBe(false);
  });
  it("holds multiple owners; mailing addresses never become owned properties", () => {
    const person = { name: { full: "Ana Ruiz" }, propertyOwner: true,
      property: { address: { street: "12 Oak St", fullAddress: "12 Oak St, GA 30518", zip: "30518", city: "Buford", state: "GA" } },
      addresses: [{ fullAddress: "99 Mailing Rd" }] };
    const result = classifyReverseItem({ persons: [person, person] }, "Ana Ruiz");
    expect(result.status).toBe("needs_review");
    const candidates = reversePropertyCandidates(result.persons);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].address).toBe("12 Oak St");
    expect(reversePropertyCandidates(classifyReverseItem({ persons: [{ ...person, property: null }] }, "Ana Ruiz").persons)).toEqual([]);
  });
  it("returns no match at zero estimated cost using one all-persons request", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ result: { data: [{ persons: [] }] } }), { status: 200 }));
    const result = await dispatchReverseItem({ apiKey: "fixture", requestId: "local", email: "fixture@example.com", fetcher: fetcher as typeof fetch });
    expect(result.status).toBe("no_match"); expect(result.estimatedCostCents).toBe(0); expect(fetcher).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetcher.mock.calls[0]?.[1]?.body as string);
    expect(body.options.propertyOwnersOnly).toBe(false); expect(body.requests).toHaveLength(1);
  });
  it("uncertain transport holds the reservation and never retries", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("timeout"));
    const result = await dispatchReverseItem({ apiKey: "fixture", requestId: "local", fetcher });
    expect(result.uncertain).toBe(true); expect(result.estimatedCostCents).toBeNull(); expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("upload totals by source", () => {
  it("keeps file rows apart from later Matchup additions and preserves duplicate and waiting-capacity outcomes", async () => {
    const { uploadSourceTotals } = await import("../mixed-upload.server");
    const t = uploadSourceTotals([
      { id: "a", row_number: 1, outcome: "contact_only", cached: false, client_id: null },
      { id: "b", row_number: 2, outcome: "added_needs_lookup", cached: false, client_id: "c1" },
      { id: "m", row_number: 3, outcome: "added_needs_lookup", cached: false, client_id: "c2" },
      { id: "n", row_number: 4, outcome: "added_cached", cached: true, client_id: "c3" },
    ], 2, new Set(["c1", "c2", "c3"]), [
      { status: "added", staged_id: "m" }, { status: "added", staged_id: "n" }, { status: "already_in_book", staged_id: null },
      { status: "waiting_capacity", staged_id: null }, { status: "needs_review", staged_id: null },
    ]);
    expect(t.file).toEqual({ paidLookupsWaiting: 1, savedRecordsWaiting: 0 });
    expect(t.matchup).toEqual({ added: 2, waitingApproval: 1, savedRecordsWaiting: 1, alreadyInBook: 1, waitingCapacity: 1, needsReview: 1, notThisPerson: 0 });
  });
});

describe("which identifiers a paid search may send", () => {
  const done = (phone: string | null, email: string | null, status = "no_match") => ({ status, input_phone: phone, input_email: email });
  const none = { phone: false, email: false };
  it("a supplied invalid email or phone fails the whole input instead of narrowing the search", () => {
    expect(uploadReverseInput({ phone: "6787000001", email: "a@example.com, b@example.com" })).toMatchObject({ ok: false });
    expect(uploadReverseInput({ phone: "12", email: "a@example.com" })).toMatchObject({ ok: false });
    expect(uploadReverseInput({ phone: "6787000001", email: "" })).toMatchObject({ ok: true, phone: "6787000001" });
  });
  it("a first search sends both identifiers unless either was searched in the workspace", () => {
    expect(reverseSearchPlan({ phone: "1", email: "a@b.co" }, [], none)).toEqual({ ok: true, phone: "1", email: "a@b.co", corrected: false });
    expect(reverseSearchPlan({ phone: "1", email: "a@b.co" }, [], { phone: true, email: false })).toMatchObject({ ok: false, code: "already_searched" });
  });
  it("after an earlier search only a never-searched identifier is sent", () => {
    expect(reverseSearchPlan({ phone: "1", email: "new@b.co" }, [done("1", null)], none)).toEqual({ ok: true, email: "new@b.co", corrected: true });
    expect(reverseSearchPlan({ phone: "2", email: "a@b.co" }, [done("1", "a@b.co")], none)).toEqual({ ok: true, phone: "2", corrected: true });
  });
  it("a new combination of already-searched identifiers does not qualify", () => {
    expect(reverseSearchPlan({ phone: "1", email: "a@b.co" }, [done("1", null), done(null, "a@b.co")], none)).toMatchObject({ ok: false, code: "already_searched" });
    expect(reverseSearchPlan({ phone: "1", email: "a@b.co" }, [done("1", null)], { phone: false, email: true })).toMatchObject({ ok: false, code: "already_searched" });
    expect(reverseSearchPlan({ phone: "1" }, [done("1", "old@b.co")], none)).toMatchObject({ ok: false, code: "already_searched" });
  });
  it("a reserved, pending or uncertain earlier search blocks a new one", () => {
    for (const status of ["reserved", "pending", "provider_error"]) {
      expect(reverseSearchPlan({ phone: "2" }, [done("1", null, status)], none)).toMatchObject({ ok: false, code: "unresolved" });
    }
  });
});
