import { describe, expect, it } from "vitest";
import { copyLanguage, invitationCopy, nextInvitationStep, parseRecipientLines, recipientKeys, type SendFacts } from "../invitation-campaign";

const now = Date.parse("2026-12-20T12:00:00Z");
const daysAgo = (d: number) => new Date(now - d * 86400000).toISOString();
const facts = (o: Partial<SendFacts> = {}): SendFacts => ({ campaignState: "approved", claimed: false, suppressed: false, monthlyCount: 0, monthlyCap: 2, invitation: null, reminder: null, now, ...o });
const accepted = (d: number) => ({ status: "accepted" as const, acceptedAt: daysAgo(d) });

describe("invitation send rules", () => {
  it("sends nothing unless the campaign is approved", () => {
    expect(nextInvitationStep(facts({ campaignState: "draft" }))).toEqual({ action: "none", reason: "campaign_not_approved" });
    expect(nextInvitationStep(facts({ campaignState: "paused" }))).toEqual({ action: "none", reason: "campaign_paused" });
  });
  it("the existing monthly limit defers the invitation with a visible reason", () => {
    expect(nextInvitationStep(facts({ monthlyCount: 2 }))).toEqual({ action: "defer", reason: "monthly_limit" });
    expect(nextInvitationStep(facts({ monthlyCount: 1 })).action).toBe("invitation");
  });
  it("the existing monthly limit also defers a due reminder", () => {
    expect(nextInvitationStep(facts({ invitation: accepted(6), monthlyCount: 2 }))).toEqual({ action: "defer", reason: "monthly_limit" });
  });
  it("a reminder needs an accepted invitation at least five days old", () => {
    expect(nextInvitationStep(facts({ invitation: accepted(4.9) })).reason).toBe("reminder_not_due");
    expect(nextInvitationStep(facts({ invitation: accepted(5) })).action).toBe("reminder");
    expect(nextInvitationStep(facts({ invitation: { status: "failed", acceptedAt: null } })).action).toBe("none");
    expect(nextInvitationStep(facts({ invitation: { status: "pending", acceptedAt: null } })).action).toBe("none");
  });
  it("never more than one invitation and one reminder", () => {
    expect(nextInvitationStep(facts({ invitation: accepted(30), reminder: { status: "accepted" } }))).toEqual({ action: "none", reason: "complete" });
    expect(nextInvitationStep(facts({ invitation: accepted(30), reminder: { status: "pending" } })).action).toBe("none");
  });
  it("a claim or an opt-out stops everything", () => {
    expect(nextInvitationStep(facts({ invitation: accepted(9), claimed: true }))).toEqual({ action: "none", reason: "claimed" });
    expect(nextInvitationStep(facts({ suppressed: true }))).toEqual({ action: "none", reason: "opted_out" });
  });
});

describe("recipient intake", () => {
  it("same person and home written differently share both keys", () => {
    const a = recipientKeys({ email: " Ana@Example.invalid ", address: "12 Main Street, Apt 4", zip: "30301-1234" });
    const b = recipientKeys({ email: "ana@example.invalid", address: "12 main st unit 4", zip: "30301" });
    expect(a.emailKey).toBe(b.emailKey);
    expect(a.addressKey).toBe(b.addressKey);
    expect(a.importKey).toBe(b.importKey);
  });
  it("different units are different homes; bad email or placeholder address gives no key", () => {
    expect(recipientKeys({ email: "a@example.invalid", address: "12 Main St Apt 4", zip: "30301" }).addressKey)
      .not.toBe(recipientKeys({ email: "a@example.invalid", address: "12 Main St Apt 5", zip: "30301" }).addressKey);
    expect(recipientKeys({ email: "a@example.invalid, b@example.invalid", address: "1 A St", zip: "1" }).emailKey).toBeNull();
    expect(recipientKeys({ email: "a@example.invalid", address: "Address on file" }).addressKey).toBeNull();
  });
  it("parses pasted rows with or without a header, including quoted commas", () => {
    expect(parseRecipientLines('Ana Test, ana@example.invalid, "12 Main St, Apt 4", Atlanta, GA, 30301, es')).toEqual([
      { name: "Ana Test", email: "ana@example.invalid", address: "12 Main St, Apt 4", city: "Atlanta", state: "GA", zip: "30301", language: "es" },
    ]);
    expect(parseRecipientLines("email,name,address,zip\nb@example.invalid,Bo Test,9 Oak Rd,30302")[0]).toMatchObject({ email: "b@example.invalid", name: "Bo Test", address: "9 Oak Rd", zip: "30302" });
  });
});

describe("fixed copy", () => {
  it("uses the campaign language, or the recipient's when the campaign follows the recipient", () => {
    expect(copyLanguage("es", "en")).toBe("es");
    expect(copyLanguage("recipient", "es")).toBe("es");
    expect(copyLanguage("recipient", null)).toBe("en");
  });
  it("English and Spanish invitation and reminder carry the link and sender", () => {
    for (const kind of ["invitation", "reminder"] as const) for (const lang of ["en", "es"] as const) {
      const c = invitationCopy(kind, lang, { firstName: "Ana", senderName: "Fictional Closing Co", url: "https://sucasa.com/claim?t=x" });
      expect(c.body).toContain("https://sucasa.com/claim?t=x");
      expect(c.body).toContain("Fictional Closing Co");
      expect(c.subject.length).toBeGreaterThan(5);
    }
    expect(invitationCopy("invitation", "es", { firstName: "", senderName: "X", url: "u" }).body).toContain("Hola:");
  });
});
