/**
 * Invitation campaigns: intake, claim links and send eligibility.
 *
 * Phase 1 boundaries: nothing here sends email or SMS, calls a property
 * provider, or adds a row to any professional's client book — so no enrichment
 * is queued and no professional allowance is consumed. Every function takes the
 * privileged client as an argument; callers verify the admin first.
 */
import { copyLanguage, nextInvitationStep, recipientKeys, type IntakeRow, type SendStep } from "./invitation-campaign";
import { rowLanguage } from "./invitation-upload";

const CLAIM_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const MAX_IMPORT_ROWS = 2000;

type Admin = any;

async function reserve(admin: Admin, campaignId: string, source: "firm" | "agent", orgId: string | null, rows: unknown[]) {
  const { data, error } = await admin.rpc("reserve_invitation_households", {
    _campaign_id: campaignId, _source_type: source, _source_org_id: orgId, _rows: rows,
  });
  if (error) throw new Error(error.message ?? "Import failed.");
  return data as { outcomes: Record<string, number>; reserved: number; capacity: number; remaining: number };
}

async function toPayload(admin: Admin, row: IntakeRow, extra: Record<string, unknown> = {}) {
  const { isSuppressed } = await import("./suppression.server");
  const k = recipientKeys(row);
  const suppressed = k.emailKey
    ? await isSuppressed(admin, { email: k.emailKey, street: row.address ?? null, zip: row.zip ?? null }, { channel: "email" })
    : false;
  return {
    import_key: k.importKey, name: row.name ?? "", email: (row.email ?? "").trim(), address_line1: row.address ?? "",
    city: row.city ?? "", state: row.state ?? "", zip: row.zip ?? "", language: row.language === "es" ? "es" : "en",
    address_key: k.addressKey ?? "", suppressed, ...extra,
  };
}

/** Firm route: recipients exist only in the campaign, never in a client book. */
export async function importFirmRecipients(admin: Admin, campaignId: string, rows: IntakeRow[]) {
  if (rows.length > MAX_IMPORT_ROWS) throw new Error(`Import up to ${MAX_IMPORT_ROWS} rows at a time.`);
  const payload = [];
  for (const row of rows) payload.push(await toPayload(admin, row));
  return reserve(admin, campaignId, "firm", null, payload);
}

/**
 * Uploaded list, one bounded batch. Same intake as importFirmRecipients, plus
 * the saved outcome of every row. A row already on this campaign's list
 * (earlier import, earlier batch, or a retried batch that had in fact been
 * saved) is reported as `already` and is never reserved twice.
 */
export async function importFirmUploadBatch(admin: Admin, campaignId: string, rows: IntakeRow[]) {
  const { data: campaign } = await admin.from("invitation_campaigns").select("language").eq("id", campaignId).maybeSingle();
  if (!campaign) throw new Error("Campaign not found.");
  const resolved = rows.map((r) => ({ ...r, language: rowLanguage(r.language, campaign.language) }));
  const keys = resolved.map((r) => recipientKeys(r).importKey);
  const before = new Set((await firmRowsByKey(admin, campaignId, keys)).map((r) => r.import_key));
  const totals = await importFirmRecipients(admin, campaignId, resolved);
  const saved = new Map((await firmRowsByKey(admin, campaignId, keys)).map((r) => [r.import_key, r]));
  const seen = new Set<string>();
  const results = keys.map((key) => {
    const row = saved.get(key);
    const already = before.has(key) || seen.has(key);
    seen.add(key);
    return { status: row?.status ?? "unknown", reason: row?.reason ?? null, already };
  });
  return { results, reserved: totals.reserved, capacity: totals.capacity, remaining: totals.remaining };
}

async function firmRowsByKey(admin: Admin, campaignId: string, keys: string[]) {
  const unique = [...new Set(keys)];
  if (!unique.length) return [] as { import_key: string; status: string; reason: string | null }[];
  const quoted = unique.map((k) => `"${k.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",");
  const { data, error } = await admin.from("invitation_recipients").select("import_key, status, reason")
    .eq("campaign_id", campaignId).eq("source_type", "firm").filter("import_key", "in", `(${quoted})`);
  if (error) throw new Error("Couldn't read the saved rows. Retrying is safe.");
  return (data ?? []) as { import_key: string; status: string; reason: string | null }[];
}

/**
 * Agent route: only clients already in that agent workspace's books. Contact
 * details are read from the stored client, never from the caller, and nothing
 * is added to the book.
 */
export async function importAgentRecipients(admin: Admin, campaignId: string, agentOrgId: string, clientIds: string[]) {
  if (clientIds.length > MAX_IMPORT_ROWS) throw new Error(`Import up to ${MAX_IMPORT_ROWS} rows at a time.`);
  const { data: books } = await admin.from("lender_portfolios").select("id").eq("lender_org_id", agentOrgId);
  const bookIds = ((books ?? []) as { id: string }[]).map((b) => b.id);
  const { data: clients } = bookIds.length
    ? await admin.from("lender_portfolio_clients")
        .select("id, client_name, client_email, address_line1, city, state, zip").in("portfolio_id", bookIds).in("id", clientIds).is("archived_at", null)
    : { data: [] };
  const byId = new Map(((clients ?? []) as any[]).map((c) => [c.id as string, c]));
  const payload = [];
  for (const id of clientIds) {
    const c = byId.get(id);
    payload.push(await toPayload(admin, c
      ? { name: c.client_name, email: c.client_email, address: c.address_line1, city: c.city, state: c.state, zip: c.zip }
      : {}, { import_key: `client:${id}`, client_id: id }));
  }
  return reserve(admin, campaignId, "agent", agentOrgId, payload);
}

async function householdContext(admin: Admin, householdId: string) {
  const { data: household } = await admin.from("invitation_households").select("id, campaign_id, email_key, claimed_at").eq("id", householdId).maybeSingle();
  if (!household) return null;
  const { data: campaign } = await admin.from("invitation_campaigns").select("id, firm_id, state, sender_name, language").eq("id", household.campaign_id).maybeSingle();
  if (!campaign) return null;
  const { data: recs } = await admin.from("invitation_recipients")
    .select("id, source_type, source_org_id, source_client_id, recipient_name, email, address_line1, city, state, zip, language, status, created_at")
    .eq("household_id", householdId).in("status", ["eligible", "linked"]).order("created_at", { ascending: true });
  return { household, campaign, recipients: (recs ?? []) as any[] };
}

/** Canonical site only: campaign links never use a preview or request host. */
function canonicalOrigin(): string {
  return (process.env["SITE_URL"] ?? "https://sucasa.com").replace(/\/+$/, "");
}

/**
 * Create (or replace) the personal claim link for one reserved household.
 * Creates a link only — nothing is sent.
 */
export async function createCampaignClaimLink(admin: Admin, input: { householdId: string; actorId: string }) {
  const ctx = await householdContext(admin, input.householdId);
  const primary = ctx?.recipients[0];
  if (!ctx || !primary) throw new Error("Household not found.");
  if (ctx.campaign.state !== "approved") throw new Error("Approve the campaign before creating links.");
  if (ctx.household.claimed_at) throw new Error("This household already claimed its Home Record.");
  const { isSuppressed } = await import("./suppression.server");
  if (await isSuppressed(admin, { email: ctx.household.email_key, street: primary.address_line1, zip: primary.zip }, { channel: "email" }))
    throw new Error("This person opted out. An invitation can't be created.");
  const { signTypedInviteToken } = await import("./invite-token.server");
  const { randomUUID } = await import("crypto");
  await admin.from("invitation_claim_invites").update({ revoked_at: new Date().toISOString() })
    .eq("household_id", ctx.household.id).is("claimed_at", null).is("revoked_at", null);
  const nonce = randomUUID();
  const expires = new Date(Date.now() + CLAIM_TTL_MS);
  const { data: row, error } = await admin.from("invitation_claim_invites").insert({
    campaign_id: ctx.campaign.id, household_id: ctx.household.id,
    client_id: primary.source_type === "agent" ? primary.source_client_id : null,
    org_id: primary.source_type === "agent" ? primary.source_org_id : ctx.campaign.firm_id,
    created_by: input.actorId, email: ctx.household.email_key, nonce, expires_at: expires.toISOString(),
  }).select("id").single();
  if (error || !row) throw new Error("Couldn't create the link.");
  const token = signTypedInviteToken({ invitationId: row.id, context: "campaign_claim", email: ctx.household.email_key, nonce, ttlMs: CLAIM_TTL_MS });
  return {
    url: `${canonicalOrigin()}/claim?t=${encodeURIComponent(token)}`,
    expiresAt: expires.toISOString(),
    language: copyLanguage(ctx.campaign.language, primary.language),
  };
}

type TokenClaims = { invitationId: string; email: string; nonce?: string };

/**
 * Re-read a campaign claim link: signature is never enough. Checks the stored
 * nonce and email, revocation, expiry, that the household still belongs to the
 * same campaign, and that the link's organization is one of that household's
 * recorded sources (the purchasing firm or the agent workspace).
 */
export async function loadCampaignInvite(admin: Admin, claims: TokenClaims) {
  const { data: inv } = await admin.from("invitation_claim_invites").select("*").eq("id", claims.invitationId).maybeSingle();
  if (!inv || inv.nonce !== claims.nonce || inv.email !== claims.email) return { error: "invalid" } as const;
  if (inv.revoked_at) return { error: "replaced" } as const;
  if (!inv.claimed_at && new Date(inv.expires_at).getTime() < Date.now()) return { error: "expired" } as const;
  const ctx = await householdContext(admin, inv.household_id);
  if (!ctx || ctx.household.campaign_id !== inv.campaign_id || ctx.household.email_key !== inv.email) return { error: "invalid" } as const;
  const rec = ctx.recipients.find((r) =>
    r.source_type === "firm" ? ctx.campaign.firm_id === inv.org_id && !inv.client_id
      : r.source_org_id === inv.org_id && r.source_client_id === inv.client_id);
  if (!rec) return { error: "invalid" } as const;
  let client: { id: string | null; client_name: string | null; address_line1: string | null; city: string | null; state: string | null; zip: string | null; homeowner_id: string | null };
  if (inv.client_id) {
    const { data: c } = await admin.from("lender_portfolio_clients")
      .select("id, client_name, address_line1, city, state, zip, homeowner_id, archived_at").eq("id", inv.client_id).maybeSingle();
    if (!c || c.archived_at) return { error: "invalid" } as const;
    client = c;
  } else {
    client = { id: null, client_name: rec.recipient_name, address_line1: rec.address_line1, city: rec.city, state: rec.state, zip: rec.zip, homeowner_id: null };
  }
  const { data: firm } = await admin.from("invitation_firms").select("name").eq("id", ctx.campaign.firm_id).maybeSingle();
  return { inv, client, agentName: ctx.campaign.sender_name ?? firm?.name ?? "SuCasa", table: "invitation_claim_invites" as const } as const;
}

/** What may happen next for a household. Read-only: decides, never sends. */
export async function invitationStepFor(admin: Admin, householdId: string, now = Date.now()): Promise<SendStep> {
  const ctx = await householdContext(admin, householdId);
  const primary = ctx?.recipients[0];
  if (!ctx || !primary) return { action: "none", reason: "not_found" };
  const { isSuppressed } = await import("./suppression.server");
  const { MONTHLY_CAP } = await import("./campaigns-run.server");
  const since = new Date(now - 30 * 86400000).toISOString();
  const [{ data: sends }, { data: other }, suppressed] = await Promise.all([
    admin.from("invitation_sends").select("kind, status, provider_accepted_at, created_at").eq("household_id", householdId),
    admin.from("campaign_sends").select("id").ilike("recipient_email", ctx.household.email_key).gte("created_at", since),
    isSuppressed(admin, { email: ctx.household.email_key, street: primary.address_line1, zip: primary.zip }, { channel: "email" }),
  ]);
  const live = ((sends ?? []) as any[]);
  const pick = (kind: string) => live.find((s) => s.kind === kind && s.status !== "failed") ?? live.find((s) => s.kind === kind) ?? null;
  const inv = pick("invitation"), rem = pick("reminder");
  const own = live.filter((s) => s.status !== "failed" && Date.parse(s.created_at) >= Date.parse(since)).length;
  return nextInvitationStep({
    campaignState: ctx.campaign.state, claimed: Boolean(ctx.household.claimed_at), suppressed,
    monthlyCount: ((other ?? []) as unknown[]).length + own, monthlyCap: MONTHLY_CAP,
    invitation: inv ? { status: inv.status, acceptedAt: inv.provider_accepted_at } : null,
    reminder: rem ? { status: rem.status } : null, now,
  });
}

const SETUP_ERRORS: [RegExp, string][] = [
  [/Set the office type/, "Choose the office type before choosing a package."],
  [/invitation wave/, "This package doesn't include another invitation wave."],
  [/earlier wave/, "A campaign can't go back to an earlier wave."],
  [/before starting another wave/, "Choose a package before starting another wave."],
  [/office type cannot be cleared/, "This office already has a package, so its office type can't be cleared."],
  [/invitation_firms_lender_org_key/, "That lender organization is already linked to another office."],
  [/Lender organization not found/, "That lender organization wasn't found."],
  [/invitation_campaigns_package_key_fkey/, "That package doesn't exist."],
];
const setupError = (message: string | undefined) =>
  new Error(SETUP_ERRORS.find(([re]) => re.test(message ?? ""))?.[1] ?? "Couldn't save the office and package.");

/**
 * Admin-chosen office and package settings. Nothing is derived here: the
 * database owns the package terms (end date, waves, review entitlement, seats).
 * Only a lender office keeps a linked lender organization.
 */
export async function saveCampaignSetup(admin: Admin, input: {
  id: string; officeType: "lender" | "title" | "attorney" | null; lenderOrgId: string | null;
  packageKey: string | null; launchDate: string | null; intakeLimit: number; wave: number;
}) {
  const { data: campaign } = await admin.from("invitation_campaigns").select("id, firm_id").eq("id", input.id).maybeSingle();
  if (!campaign) throw new Error("Campaign not found.");
  if (input.packageKey && !input.officeType) throw setupError("Set the office type");
  const firm = await admin.from("invitation_firms")
    .update({ office_type: input.officeType, lender_org_id: input.officeType === "lender" ? input.lenderOrgId : null }).eq("id", campaign.firm_id);
  if (firm.error) throw setupError(firm.error.message);
  const saved = await admin.from("invitation_campaigns").update({
    package_key: input.packageKey, launch_date: input.launchDate, household_capacity: input.intakeLimit, current_wave: input.wave,
  }).eq("id", input.id);
  if (saved.error) throw setupError(saved.error.message);
  return { ok: true as const };
}

/** Add (by the email of an existing account) or remove a person who may see this office's totals. */
export async function setOfficeMember(admin: Admin, input: { campaignId: string; actorId: string; email?: string | undefined; removeUserId?: string | undefined }) {
  const { data: campaign } = await admin.from("invitation_campaigns").select("firm_id").eq("id", input.campaignId).maybeSingle();
  if (!campaign) throw new Error("Campaign not found.");
  if (input.removeUserId) {
    const { error } = await admin.from("invitation_firm_members").delete().eq("firm_id", campaign.firm_id).eq("user_id", input.removeUserId);
    if (error) throw new Error("Couldn't remove that person.");
    return { ok: true as const };
  }
  const email = (input.email ?? "").trim().toLowerCase();
  if (!email) throw new Error("Enter an email address.");
  const { data: person } = await admin.from("profiles").select("id").ilike("email", email.replace(/[\\%_]/g, "\\$&")).limit(1).maybeSingle();
  if (!person) throw new Error("No SuCasa account uses that email yet. Ask them to sign up first.");
  const { error } = await admin.from("invitation_firm_members")
    .upsert({ firm_id: campaign.firm_id, user_id: person.id, added_by: input.actorId }, { onConflict: "firm_id,user_id", ignoreDuplicates: true });
  if (error) throw new Error("Couldn't add that person.");
  return { ok: true as const };
}

/** Totals for the offices this person is authorized for. Counts only; the list is empty for anyone else. */
export async function officeTotalsFor(admin: Admin, userId: string) {
  const { data, error } = await admin.rpc("invitation_office_totals", { _user_id: userId });
  if (error) throw new Error("Couldn't load your campaign totals.");
  return (data ?? []) as import("./invitation-campaign.functions").OfficeCampaignTotals[];
}
