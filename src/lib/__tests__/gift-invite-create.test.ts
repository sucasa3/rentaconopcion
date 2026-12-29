import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const state = {
  tables: {} as Record<string, Row[]>,
  optedOut: new Set<string>(),
  emails: [] as { to: string; opts: Row }[],
  emailResult: { sent: true } as Row,
};
function fake() {
  let seq = 0;
  return {
    from: (name: string) => {
      const rows = (state.tables[name] ??= []);
      const f: ((r: Row) => boolean)[] = [];
      let mode = "select",
        patch: Row = {},
        added: Row[] = [];
      const run = () => {
        if (mode === "insert") return { data: added, error: null };
        const hit = rows.filter((r) => f.every((x) => x(r)));
        if (mode === "update") hit.forEach((r) => Object.assign(r, patch));
        return { data: hit, error: null };
      };
      const q: any = {
        select: () => q,
        order: () => q,
        limit: () => q,
        insert: (v: Row) => {
          mode = "insert";
          const r = { id: `${name}-${++seq}`, ...v };
          rows.push(r);
          added = [r];
          return q;
        },
        update: (v: Row) => {
          mode = "update";
          patch = v;
          return q;
        },
        eq: (c: string, v: unknown) => {
          f.push((r) => r[c] === v);
          return q;
        },
        is: (c: string, v: unknown) => {
          f.push((r) => (r[c] ?? null) === v);
          return q;
        },
        in: (c: string, v: unknown[]) => {
          f.push((r) => v.includes(r[c]));
          return q;
        },
        maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
        single: async () => {
          const d = run().data[0] ?? null;
          return { data: d, error: d ? null : { message: "none" } };
        },
        then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
      };
      return q;
    },
  };
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: fake() }));
vi.mock("../suppression.server", () => ({
  isSuppressed: async (_a: unknown, i: { email?: string | null }) =>
    state.optedOut.has(i.email ?? ""),
}));
vi.mock("../email-templates/send-email", () => ({
  sendTemplateEmail: async (_t: string, to: string, opts: Row) => {
    state.emails.push({ to, opts });
    return state.emailResult;
  },
}));
process.env["INVITE_TOKEN_SECRET"] = "test-secret-for-gift-links";

import {
  manageGiftHandler,
  createGiftLinkHandler,
  listGiftLinksHandler,
} from "../homeowner-claim-create";
import { verifyTypedInviteToken } from "../invite-token.server";
import { resolveGiftCodeHandler } from "../gift-link.server";
const call = (userId: string, data: Row) =>
  createGiftLinkHandler({
    data: { name: "Ana Test", ...data } as any,
    context: { userId },
    requestUrl: "https://sucasa.com/_serverFn/x",
  });

describe("gift invitations from the sender's own book (mocked storage and delivery)", () => {
  beforeEach(() => {
    state.tables = {
      lender_members: [
        { user_id: "owner", lender_org_id: "agency" },
        { user_id: "officer", lender_org_id: "agency" },
      ],
      lender_orgs: [{ id: "agency", org_type: "agent" }],
      lender_portfolios: [{ id: "shared", lender_org_id: "agency", assigned_user_id: "officer" }],
      profiles: [{ id: "owner", full_name: "Olive Owner", email: "olive@example.invalid" }],
    };
    state.optedOut.clear();
    state.emails = [];
    state.emailResult = { sent: true };
  });

  it("needs only a name and a phone: the owner's own book is created, another member's book is never used, and nothing joins the book or is sent", async () => {
    const r = await call("owner", { phone: "(404) 555-0100", workspace: "agent" });
    expect(r.url).toMatch(/^https:\/\/sucasa\.com\/g\/[A-Za-z0-9]{10}$/);
    expect(state.tables["homeowner_gift_invites"]![0]!["short_code"]).toBe(
      r.url.slice("https://sucasa.com/g/".length),
    );
    expect(r).toMatchObject({ emailed: null, phone: "4045550100" });
    const invite = state.tables["homeowner_gift_invites"]![0]!;
    const own = state.tables["lender_portfolios"]!.find((b) => b["assigned_user_id"] === "owner")!;
    expect(invite).toMatchObject({
      portfolio_id: own["id"],
      org_id: "agency",
      created_by: "owner",
      email: null,
    });
    expect(invite["portfolio_id"]).not.toBe("shared");
    expect(state.tables["lender_portfolio_clients"] ?? []).toHaveLength(0);
    expect(state.tables["property_enrichment_queue"] ?? []).toHaveLength(0);
    expect(state.emails).toHaveLength(0);
  });

  it("opens a short /g/ code into the claim flow, and an unknown code opens nothing", async () => {
    const r = await call("owner", { phone: "(404) 555-0100", workspace: "agent" });
    const code = r.url.slice("https://sucasa.com/g/".length);
    const hit = await resolveGiftCodeHandler({ code });
    expect(hit.ok).toBe(true);
    if (hit.ok)
      expect(verifyTypedInviteToken(hit.token)).toMatchObject({
        ok: true,
        claims: { context: "gift_claim" },
      });
    expect((await resolveGiftCodeHandler({ code: "zzzzzzzzzz" })).ok).toBe(false);
  });

  it("sends one email through the marketing gate in the chosen language and records the delivery status", async () => {
    const r = await call("owner", { email: "Ana@Example.invalid", lang: "es", sendEmail: true });
    expect(r.emailed).toBe("sent");
    expect(state.emails).toHaveLength(1);
    expect(state.emails[0]).toMatchObject({
      to: "ana@example.invalid",
      opts: {
        purpose: "marketing",
        replyTo: "olive@example.invalid",
        templateData: { lang: "es", senderName: "Olive Owner", firstName: "Ana" },
      },
    });
    expect((await listGiftLinksHandler({ context: { userId: "owner" } }))[0]).toMatchObject({
      emailed: true,
      inBook: false,
    });
    expect(await listGiftLinksHandler({ context: { userId: "officer" } })).toHaveLength(0);
  });

  it("reports a blocked email without failing, and a newer link for the same person replaces the earlier one", async () => {
    state.emailResult = { sent: false, reason: "contact_preference" };
    expect((await call("owner", { email: "ana@example.invalid", sendEmail: true })).emailed).toBe(
      "blocked",
    );
    await call("owner", { email: "ana@example.invalid" });
    const rows = state.tables["homeowner_gift_invites"]!;
    expect(rows).toHaveLength(2);
    expect(rows[0]!["revoked_at"]).toBeTruthy();
    expect(rows[1]!["revoked_at"] ?? null).toBeNull();
  });

  it("creates nothing for an opted-out recipient or for an account without a workspace", async () => {
    state.optedOut.add("ana@example.invalid");
    await expect(call("owner", { email: "ana@example.invalid", sendEmail: true })).rejects.toThrow(
      "opted out",
    );
    await expect(call("stranger", { phone: "4045550100" })).rejects.toThrow("workspace");
    expect(state.tables["homeowner_gift_invites"] ?? []).toHaveLength(0);
    expect(state.emails).toHaveLength(0);
  });
  const manage = (
    gift: { id: string; expiresAt: string },
    action: "reuse" | "resend" | "replace",
    userId = "owner",
  ) =>
    manageGiftHandler({
      context: { userId },
      requestUrl: "https://sucasa.com/_serverFn/x",
      data: {
        id: gift.id,
        expiresAt: gift.expiresAt,
        workspace: "agent",
        lang: "es",
        origin: "https://sucasa.com",
        action,
      },
    });

  it("reuses and resends the same gift without creating another invitation", async () => {
    const original = await call("owner", { email: "ana@example.invalid", sendEmail: true });
    expect(await manage(original, "reuse")).toMatchObject({
      url: original.url,
      expiresAt: original.expiresAt,
    });
    expect(original.messages.en).toContain("UTC");
    expect(original.messages.es).toContain("UTC");
    expect(state.emails).toHaveLength(1);
    expect((await manage(original, "resend")).emailed).toBe("sent");
    expect(state.emails[1]).toMatchObject({
      to: "ana@example.invalid",
      opts: {
        purpose: "marketing",
        templateData: { claimUrl: original.url, expiresAt: original.expiresAt, lang: "es" },
      },
    });
    expect(state.emails[1]!.opts.idempotencyKey).not.toBe(state.emails[0]!.opts.idempotencyKey);
    expect(state.tables.homeowner_gift_invites).toHaveLength(1);
  });
  it("rotates the code and nonce once and clears the old delivery status", async () => {
    const original = await call("owner", { email: "ana@example.invalid", sendEmail: true });
    const row = state.tables.homeowner_gift_invites![0]!;
    const nonce = row.nonce;
    const next = await manage(original, "replace");
    expect(next.url).not.toBe(original.url);
    expect(row.nonce).not.toBe(nonce);
    expect((await resolveGiftCodeHandler({ code: original.url.split("/").pop()! })).ok).toBe(false);
    await expect(manage(original, "replace")).rejects.toThrow();
    expect(state.emails).toHaveLength(1);
    expect(
      (
        await listGiftLinksHandler({ context: { userId: "owner" }, data: { workspace: "agent" } })
      )[0]?.emailed,
    ).toBe(false);
    expect(
      await listGiftLinksHandler({ context: { userId: "owner" }, data: { workspace: "lender" } }),
    ).toHaveLength(0);
  });
  it("keeps phone sharing available and renews expired gifts without email", async () => {
    const gift = await call("owner", { phone: "4045550100" });
    expect((await manage(gift, "reuse")).phone).toBe("4045550100");
    await expect(manage(gift, "resend")).rejects.toThrow();
    const expired = { ...gift, expiresAt: "2020-01-01T00:00:00Z" };
    state.tables.homeowner_gift_invites![0]!.expires_at = expired.expiresAt;
    await expect(manage(expired, "reuse")).rejects.toThrow();
    expect(Date.parse((await manage(expired, "replace")).expiresAt)).toBeGreaterThan(Date.now());
    expect(state.emails).toHaveLength(0);
  });
  it.each(["reuse", "replace", "resend"] as const)(
    "refuses unauthorized or unavailable gifts for %s",
    async (action) => {
      const gift = await call("owner", { email: "ana@example.invalid" });
      await expect(manage(gift, action, "officer")).rejects.toThrow();
      state.optedOut.add("ana@example.invalid");
      await expect(manage(gift, action)).rejects.toThrow();
      state.optedOut.clear();
      const row = state.tables.homeowner_gift_invites![0]!;
      row.claimed_at = new Date().toISOString();
      await expect(manage(gift, action)).rejects.toThrow();
      row.claimed_at = null;
      row.revoked_at = new Date().toISOString();
      await expect(manage(gift, action)).rejects.toThrow();
      expect(state.emails).toHaveLength(0);
    },
  );
});
