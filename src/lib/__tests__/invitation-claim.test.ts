import { beforeEach, describe, expect, it, vi } from "vitest";

// Mocked check: in-memory tables stand in for the database; no network, email or provider is reachable.
process.env["INVITE_TOKEN_SECRET"] = "test-only-secret";
process.env["SITE_URL"] = "https://sucasa.com";
const optedOut = new Set<string>();
vi.mock("../suppression.server", () => ({ isSuppressed: async (_a: unknown, i: { email?: string }) => optedOut.has(i.email ?? "") }));
vi.mock("../campaigns-run.server", () => ({ MONTHLY_CAP: 2 }));

import { createCampaignClaimLink, invitationStepFor } from "../invitation-campaign.server";
import { claimAddress, claimHome, claimPreview } from "../homeowner-claim.server";
import { signTypedInviteToken } from "../invite-token.server";
import { giftTokenSubject, normalizeGiftPhone } from "../homeowner-claim";

type Row = Record<string, any>;
function fakeAdmin(tables: Record<string, Row[]>, users: Record<string, { email: string; confirmed: boolean }>) {
  let seq = 0;
  const writes: string[] = [];
  const from = (name: string) => {
    const rows = (tables[name] ??= []);
    const filters: ((r: Row) => boolean)[] = [];
    let mode: "select" | "update" | "insert" = "select";
    let patch: Row = {}, inserted: Row[] = [], sort: { col: string; asc: boolean } | null = null;
    const exec = () => {
      if (mode === "insert") return { data: inserted, error: null };
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (mode === "update") hit.forEach((r) => Object.assign(r, patch));
      if (sort) { const s = sort; hit.sort((a, b) => (a[s.col] < b[s.col] ? -1 : 1) * (s.asc ? 1 : -1)); }
      return { data: hit, error: null };
    };
    const q: any = {
      select: () => q,
      insert: (v: Row) => { mode = "insert"; writes.push(name); const r = { id: `${name}-${++seq}`, created_at: new Date(Date.now() + seq).toISOString(), ...v }; rows.push(r); inserted = [r]; return q; },
      update: (v: Row) => { mode = "update"; writes.push(name); patch = v; return q; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q; },
      ilike: (c: string, v: string) => { filters.push((r) => String(r[c] ?? "").toLowerCase() === v.toLowerCase()); return q; },
      is: (c: string, v: unknown) => { filters.push((r) => (r[c] ?? null) === v); return q; },
      in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return q; },
      gte: (c: string, v: string) => { filters.push((r) => r[c] >= v); return q; },
      order: (col: string, o?: { ascending?: boolean }) => { sort = { col, asc: o?.ascending !== false }; return q; },
      maybeSingle: async () => { const r = exec(); return { data: r.data[0] ?? null, error: null }; },
      single: async () => { const r = exec(); return { data: r.data[0] ?? null, error: r.data[0] ? null : { message: "none" } }; },
      then: (ok: (v: unknown) => unknown) => Promise.resolve(exec()).then(ok),
    };
    return q;
  };
  return {
    from, writes, tables,
    auth: { admin: { getUserById: async (id: string) => ({ data: { user: users[id] ? { email: users[id]!.email, email_confirmed_at: users[id]!.confirmed ? "x" : null } : null } }) } },
  };
}

const FIRM = "firm-1", OTHER_FIRM = "firm-2", CAMP = "camp-1", AGENT_ORG = "agent-org", ADMIN = "admin-1";
const users = {
  ana: { email: "ana@example.invalid", confirmed: true },
  stranger: { email: "someone-else@example.invalid", confirmed: true },
  unverified: { email: "ana@example.invalid", confirmed: false },
  twin: { email: "ana@example.invalid", confirmed: true },
  cy: { email: "cy@example.invalid", confirmed: true },
};
let db: ReturnType<typeof fakeAdmin>;
beforeEach(() => {
  optedOut.clear();
  db = fakeAdmin({
    invitation_firms: [{ id: FIRM, name: "Fictional Closing Co" }, { id: OTHER_FIRM, name: "Other Fictional Firm" }],
    invitation_campaigns: [{ id: CAMP, firm_id: FIRM, state: "approved", sender_name: "Fictional Closing Co", language: "recipient" }],
    invitation_households: [
      { id: "h-ana", campaign_id: CAMP, email_key: "ana@example.invalid", claimed_at: null },
      { id: "h-cy", campaign_id: CAMP, email_key: "cy@example.invalid", claimed_at: null },
    ],
    invitation_recipients: [
      { id: "r1", household_id: "h-ana", source_type: "firm", source_org_id: null, source_client_id: null, recipient_name: "Ana Test", address_line1: "12 Test Lane", city: "Atlanta", state: "GA", zip: "30301", language: "es", status: "eligible", created_at: "2026-12-01" },
      { id: "r2", household_id: "h-cy", source_type: "agent", source_org_id: AGENT_ORG, source_client_id: "client-cy", recipient_name: "Cy Test", address_line1: "9 Oak Rd", zip: "30302", language: "en", status: "eligible", created_at: "2026-12-01" },
    ],
    lender_portfolio_clients: [{ id: "client-cy", client_name: "Cy Test", address_line1: "9 Oak Rd", city: "Atlanta", state: "GA", zip: "30302", homeowner_id: null, archived_at: null }],
    invitation_claim_invites: [], invitation_sends: [], campaign_sends: [], home_profiles: [], homeowner_claim_invites: [], profiles: [],
  }, users);
});
const tokenOf = (url: string) => decodeURIComponent(url.split("?t=")[1] ?? "");
const link = async (h = "h-ana") => tokenOf((await createCampaignClaimLink(db, { householdId: h, actorId: ADMIN })).url);

describe("campaign claim links (mocked storage)", () => {
  it("uses the canonical site and the recipient's language", async () => {
    const l = await createCampaignClaimLink(db, { householdId: "h-ana", actorId: ADMIN });
    expect(l.url.startsWith("https://sucasa.com/claim?t=")).toBe(true);
    expect(l.language).toBe("es");
  });

  it("firm-direct claim works with no agent, connects nobody and touches no client book", async () => {
    const t = await link();
    const p = await claimPreview(db, t);
    expect(p).toMatchObject({ ok: true, firstName: "Ana", agentName: "Fictional Closing Co", connectable: false });
    expect(JSON.stringify(p)).not.toContain("Test Lane");
    expect(await claimAddress(db, t, "ana")).toEqual({ ok: true, existingHome: null, address: "12 Test Lane, Atlanta, GA, 30301" });
    db.writes.length = 0;
    expect(await claimHome(db, "ana", { token: t, homeCorrect: true })).toEqual({ ok: true, outcome: null, homeConfirmed: true });
    expect(db.tables["invitation_claim_invites"]![0]).toMatchObject({ claimed_by: "ana", connection_outcome: null, home_corrected: false });
    expect(db.tables["home_profiles"]).toHaveLength(1);
    expect([...new Set(db.writes)].sort()).toEqual(["home_profiles", "invitation_claim_invites"]);
  });

  it("rejects the wrong recipient and an unverified email before showing the address", async () => {
    const t = await link();
    expect(await claimAddress(db, t, "stranger")).toEqual({ ok: false, reason: "email_mismatch" });
    expect(await claimAddress(db, t, "unverified")).toEqual({ ok: false, reason: "email_mismatch" });
    expect(await claimHome(db, "stranger", { token: t, homeCorrect: true })).toEqual({ ok: false, reason: "email_mismatch" });
    expect(db.tables["invitation_claim_invites"]![0]!["claimed_at"] ?? null).toBeNull();
  });

  it("rejects expired, replaced and tampered links", async () => {
    const first = await link();
    const second = await link();
    expect(await claimPreview(db, first)).toEqual({ ok: false, reason: "replaced" });
    db.tables["invitation_claim_invites"]![1]!["expires_at"] = new Date(Date.now() - 1000).toISOString();
    expect(await claimPreview(db, second)).toEqual({ ok: false, reason: "expired" });
    expect(await claimPreview(db, `${second}x`)).toEqual({ ok: false, reason: "invalid" });
  });

  it("rejects a link whose firm or campaign does not match the household", async () => {
    const t = await link();
    const inv = db.tables["invitation_claim_invites"]![0]!;
    inv["org_id"] = OTHER_FIRM;
    expect(await claimPreview(db, t)).toEqual({ ok: false, reason: "invalid" });
    inv["org_id"] = FIRM; inv["campaign_id"] = "camp-other";
    expect(await claimPreview(db, t)).toEqual({ ok: false, reason: "invalid" });
    inv["campaign_id"] = CAMP;
    expect((await claimPreview(db, t)).ok).toBe(true);
  });

  it("a campaign link cannot be replayed as a professional's link, or the reverse", async () => {
    await link();
    const inv = db.tables["invitation_claim_invites"]![0]!;
    const forged = signTypedInviteToken({ invitationId: inv["id"], context: "homeowner_claim", email: inv["email"], nonce: inv["nonce"] });
    expect(await claimPreview(db, forged)).toEqual({ ok: false, reason: "invalid" });
  });

  it("a second account cannot take over a claimed record; the same homeowner can reopen it", async () => {
    const t = await link();
    await claimHome(db, "ana", { token: t, homeCorrect: true });
    expect(await claimHome(db, "twin", { token: t, homeCorrect: true })).toEqual({ ok: false, reason: "already_claimed" });
    expect((await claimHome(db, "ana", { token: t, homeCorrect: true })).ok).toBe(true);
    expect(db.tables["home_profiles"]).toHaveLength(1);
  });

  it("keeps an existing homeowner's Home Record and holds a corrected address for review", async () => {
    db.tables["home_profiles"]!.push({ id: "hp", user_id: "ana", address: "Their own saved address" });
    const t = await link();
    expect(await claimHome(db, "ana", { token: t, homeCorrect: false })).toEqual({ ok: false, reason: "need_address" });
    await claimHome(db, "ana", { token: t, homeCorrect: false, correctedAddress: "77 Real St" });
    expect(db.tables["home_profiles"]).toEqual([{ id: "hp", user_id: "ana", address: "Their own saved address" }]);
    expect(db.tables["invitation_claim_invites"]![0]).toMatchObject({ home_corrected: true, corrected_address: "77 Real St", home_confirmed_at: null });
  });

  it("agent-route link connects only when the homeowner chooses to", async () => {
    const t = await link("h-cy");
    expect(await claimPreview(db, t)).toMatchObject({ ok: true, connectable: true });
    expect(await claimHome(db, "cy", { token: t, homeCorrect: true })).toMatchObject({ ok: true, outcome: "declined" });
    expect(db.tables["lender_portfolio_clients"]![0]!["homeowner_id"]).toBeNull();
    expect(await claimHome(db, "cy", { token: t, homeCorrect: true, connect: "accept" })).toMatchObject({ ok: true, outcome: "accepted" });
    expect(db.tables["lender_portfolio_clients"]![0]!["homeowner_id"]).toBe("cy");
  });

  it("no link for a draft or paused campaign, a claimed household or an opted-out person", async () => {
    db.tables["invitation_campaigns"]![0]!["state"] = "paused";
    await expect(link()).rejects.toThrow("Approve the campaign");
    db.tables["invitation_campaigns"]![0]!["state"] = "approved";
    optedOut.add("ana@example.invalid");
    await expect(link()).rejects.toThrow("opted out");
    optedOut.clear();
    db.tables["invitation_households"]![0]!["claimed_at"] = "2026-12-02";
    await expect(link()).rejects.toThrow("already claimed");
    expect(db.tables["invitation_claim_invites"]).toHaveLength(0);
  });
});

describe("send eligibility (mocked storage, decides only)", () => {
  const recent = (d: number) => new Date(Date.now() - d * 86400000).toISOString();
  it("existing monthly emails count: an exhausted allowance defers instead of sending", async () => {
    expect(await invitationStepFor(db, "h-ana")).toEqual({ action: "invitation", reason: "ready" });
    db.tables["campaign_sends"]!.push({ id: 1, recipient_email: "Ana@Example.invalid", created_at: recent(3) }, { id: 2, recipient_email: "ana@example.invalid", created_at: recent(10) });
    expect(await invitationStepFor(db, "h-ana")).toEqual({ action: "defer", reason: "monthly_limit" });
    db.tables["campaign_sends"]!.forEach((s) => { s["created_at"] = recent(40); });
    expect((await invitationStepFor(db, "h-ana")).action).toBe("invitation");
  });
  it("one earlier monthly email plus the invitation leaves no room for the reminder", async () => {
    db.tables["campaign_sends"]!.push({ id: 1, recipient_email: "ana@example.invalid", created_at: recent(8) });
    db.tables["invitation_sends"]!.push({ household_id: "h-ana", kind: "invitation", status: "accepted", provider_accepted_at: recent(6), created_at: recent(6) });
    expect(await invitationStepFor(db, "h-ana")).toEqual({ action: "defer", reason: "monthly_limit" });
  });
  it("claim, opt-out and pause each stop the reminder", async () => {
    db.tables["invitation_sends"]!.push({ household_id: "h-ana", kind: "invitation", status: "accepted", provider_accepted_at: recent(6), created_at: recent(6) });
    expect(await invitationStepFor(db, "h-ana")).toEqual({ action: "reminder", reason: "ready" });
    optedOut.add("ana@example.invalid");
    expect((await invitationStepFor(db, "h-ana")).reason).toBe("opted_out");
    optedOut.clear();
    db.tables["invitation_campaigns"]![0]!["state"] = "paused";
    expect((await invitationStepFor(db, "h-ana")).reason).toBe("campaign_paused");
    db.tables["invitation_campaigns"]![0]!["state"] = "approved";
    db.tables["invitation_households"]![0]!["claimed_at"] = recent(1);
    expect((await invitationStepFor(db, "h-ana")).reason).toBe("claimed");
    expect(db.writes).toEqual([]);
  });
});

describe("gift links: name plus email or phone, address on arrival (mocked storage)", () => {
  const HOME = { street: "5 Gift Ct", city: "Atlanta", state: "ga", zip: "30303" };
  const gift = (o: { email?: string; phone?: string }) => {
    const row = { id: `gift-${db.tables["homeowner_gift_invites"]?.length ?? 0}`, portfolio_id: "book-1", org_id: AGENT_ORG, created_by: "sender", recipient_name: "Ana Test", email: o.email ?? null, phone: o.phone ?? null, nonce: "n1", expires_at: new Date(Date.now() + 864e5).toISOString(), revoked_at: null, claimed_at: null, claimed_by: null, connection_outcome: null, client_id: null };
    (db.tables["homeowner_gift_invites"] ??= []).push(row);
    db.tables["profiles"]!.push({ id: "sender", full_name: "Neil Terc" }, { id: "ana", address: null }, { id: "stranger", address: null });
    return signTypedInviteToken({ invitationId: row.id, context: "gift_claim", email: giftTokenSubject(row), nonce: "n1" });
  };

  it("accepts a 10-digit mobile number and rejects anything else", () => {
    expect(normalizeGiftPhone("(404) 555-0100")).toBe("4045550100");
    expect(normalizeGiftPhone("+1 404 555 0100")).toBe("4045550100");
    expect(normalizeGiftPhone("555-0100")).toBeNull();
  });

  it("a phone-only link shows no email, asks for an address and is claimed once by one verified account", async () => {
    const t = gift({ phone: "4045550100" });
    expect(await claimPreview(db, t)).toMatchObject({ ok: true, firstName: "Ana", agentName: "Neil Terc", email: null, maskedEmail: null, needsAddress: true, connectable: false });
    expect(await claimHome(db, "unverified", { token: t, homeCorrect: true, address: HOME })).toEqual({ ok: false, reason: "email_mismatch" });
    expect(await claimHome(db, "ana", { token: t, homeCorrect: true })).toEqual({ ok: false, reason: "need_address" });
    expect(await claimHome(db, "ana", { token: t, homeCorrect: true, address: { ...HOME, city: "", state: "", zip: "" } })).toEqual({ ok: false, reason: "need_address" });
    expect(db.tables["homeowner_gift_invites"]![0]!["claimed_at"]).toBeNull();
    expect(await claimHome(db, "ana", { token: t, homeCorrect: true, address: HOME })).toEqual({ ok: true, outcome: null, homeConfirmed: true });
    expect(await claimHome(db, "stranger", { token: t, homeCorrect: true, address: HOME })).toEqual({ ok: false, reason: "already_claimed" });
    expect(db.tables["lender_portfolio_clients"]!.filter((c) => c["portfolio_id"] === "book-1")).toHaveLength(0);
  });

  it("a gift saves the private address and claim attribution without adding a contact", async () => {
    const t = gift({ phone: "4045550100" });
    await claimHome(db, "ana", { token: t, homeCorrect: true, address: HOME });
    expect(db.tables["profiles"]!.find((p) => p["id"] === "ana")).toMatchObject({ address: "5 Gift Ct", city: "Atlanta", state: "GA", zip: "30303" });
    expect(db.tables["home_profiles"]![0]).toMatchObject({ user_id: "ana", address: "5 Gift Ct, Atlanta, GA 30303" });
    expect(db.tables["lender_portfolio_clients"]!.filter((c) => c["portfolio_id"] === "book-1")).toHaveLength(0);
    expect(db.tables["homeowner_gift_invites"]![0]).toMatchObject({ claimed_by: "ana", connection_outcome: null, client_id: null });
  });

  it("ignores legacy acceptance even for a matching client in the sender's book", async () => {
    const t = gift({ email: "ana@example.invalid" });
    const clients = db.tables["lender_portfolio_clients"]!;
    clients.push({ id: "existing", portfolio_id: "book-1", client_email: "ana@example.invalid", homeowner_id: null, archived_at: null });
    const before = structuredClone(clients);
    expect(await claimHome(db, "ana", { token: t, homeCorrect: true, address: HOME, connect: "accept" })).toMatchObject({ ok: true, outcome: null });
    expect(clients).toEqual(before);
    expect(db.tables["homeowner_gift_invites"]![0]).toMatchObject({ connection_outcome: null, client_id: null });
  });

  it("a legacy decline keeps the address out of the sender's book", async () => {
    const t = gift({ phone: "4045550100" });
    expect(await claimHome(db, "ana", { token: t, homeCorrect: true, address: HOME, connect: "decline" })).toEqual({ ok: true, outcome: null, homeConfirmed: true });
    expect(db.tables["lender_portfolio_clients"]!.filter((c) => c["portfolio_id"] === "book-1")).toHaveLength(0);
    expect(db.tables["homeowner_gift_invites"]![0]).toMatchObject({ connection_outcome: null, client_id: null });
    expect(db.tables["profiles"]!.find((p) => p["id"] === "ana")!["address"]).toBe("5 Gift Ct");
  });

  it("an email gift link works only for that verified email", async () => {
    const t = gift({ email: "ana@example.invalid" });
    expect(await claimPreview(db, t)).toMatchObject({ ok: true, email: "ana@example.invalid", needsAddress: true });
    expect(await claimHome(db, "stranger", { token: t, homeCorrect: true, address: HOME })).toEqual({ ok: false, reason: "email_mismatch" });
    expect(await claimHome(db, "ana", { token: t, homeCorrect: true, address: HOME })).toMatchObject({ ok: true, outcome: null });
  });

  it("a gift requires explicit acceptance and never replaces an existing home", async () => {
    const t = gift({ phone: "4045550100" });
    db.tables["profiles"]!.find((p) => p["id"] === "ana")!["address"] = "1 Existing Home";
    db.writes.length = 0;
    expect(await claimHome(db, "ana", { token: t, homeCorrect: true, address: HOME })).toEqual({ ok: false, reason: "existing_home" });
    expect(db.writes).toEqual([]);
    expect(db.tables["homeowner_gift_invites"]![0]!["claimed_at"]).toBeNull();
    expect(await claimHome(db, "ana", { token: t, homeCorrect: true, existingHome: "1 Existing Home" })).toMatchObject({ ok: true, outcome: null });
    expect(db.writes).toEqual(["homeowner_gift_invites"]);
    expect(db.tables["home_profiles"]).toEqual([]);
    expect(db.tables["lender_portfolio_clients"]!.filter((c) => c["portfolio_id"] === "book-1")).toHaveLength(0);
    expect(db.tables["homeowner_gift_invites"]![0]).toMatchObject({ connection_outcome: null, client_id: null });
    expect(db.tables["profiles"]!.find((p) => p["id"] === "ana")!["address"]).toBe("1 Existing Home");
  });

  it("only the verified recipient can read their saved home; public preview never exposes it", async () => {
    const t = gift({ email: "ana@example.invalid" });
    db.tables["profiles"]!.find(p => p["id"] === "ana")!["address"] = "1 Private Home";
    expect(JSON.stringify(await claimPreview(db, t))).not.toContain("1 Private Home");
    expect(await claimAddress(db, t, "stranger")).toEqual({ ok: false, reason: "email_mismatch" });
    expect(await claimAddress(db, t, "ana")).toMatchObject({ ok: true, existingHome: "1 Private Home" });
  });

  it("detects a legacy home and rejects a stale acknowledgement before any writes", async () => {
    const t = gift({ phone: "4045550100" });
    db.tables["home_profiles"]!.push({ user_id: "ana", address: "1 Legacy Home" });
    expect(await claimAddress(db, t, "ana")).toMatchObject({ existingHome: "1 Legacy Home" });
    db.writes.length = 0;
    expect(await claimHome(db, "ana", { token: t, homeCorrect: true, existingHome: "Old home", address: HOME })).toEqual({ ok: false, reason: "existing_home" });
    expect(db.writes).toEqual([]);
    expect(await claimHome(db, "ana", { token: t, homeCorrect: true, existingHome: "1 Legacy Home" })).toMatchObject({ ok: true });
    expect(db.writes).toEqual(["homeowner_gift_invites"]);
  });

  it("a saved-home lookup failure stops the claim without consuming the gift", async () => {
    const t = gift({ phone: "4045550100" });
    const from = db.from;
    vi.spyOn(db, "from").mockImplementation((name: string) => {
      const q = from(name);
      const select = q.select;
      q.select = (columns: string) => {
        if (name === "profiles" && columns === "address, city, state, zip") {
          q.maybeSingle = async () => ({ data: null, error: { message: "offline" } });
        }
        return select(columns);
      };
      return q;
    });
    db.writes.length = 0;
    await expect(claimHome(db, "ana", { token: t, homeCorrect: true, address: HOME })).rejects.toThrow("Unable to read home");
    expect(db.writes).toEqual([]);
    expect(db.tables["homeowner_gift_invites"]![0]!["claimed_at"]).toBeNull();
  });

  it("reopening a claimed gift still requires acknowledging the saved home", async () => {
    const t = gift({ phone: "4045550100" });
    await claimHome(db, "ana", { token: t, homeCorrect: true, address: HOME });
    db.writes.length = 0;
    expect(await claimHome(db, "ana", { token: t, homeCorrect: true, address: HOME })).toMatchObject({ ok: false, reason: "existing_home" });
    const address = await claimAddress(db, t, "ana");
    expect(await claimHome(db, "ana", { token: t, homeCorrect: true, existingHome: address.ok ? address.existingHome! : "" })).toMatchObject({ ok: true });
    expect(db.writes).toEqual([]);
  });

  it("a gift link cannot be replayed as another kind of link, and a replaced link stops working", async () => {
    const t = gift({ phone: "4045550100" });
    const row = db.tables["homeowner_gift_invites"]![0]!;
    const forged = signTypedInviteToken({ invitationId: row["id"], context: "homeowner_claim", email: giftTokenSubject(row as any), nonce: "n1" });
    expect(await claimPreview(db, forged)).toEqual({ ok: false, reason: "invalid" });
    row["revoked_at"] = new Date().toISOString();
    expect(await claimPreview(db, t)).toEqual({ ok: false, reason: "replaced" });
  });
});
