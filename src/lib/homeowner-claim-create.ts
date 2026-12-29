import { PLATFORM_BASE_URL } from "./site-urls";
import { resolveInviteOrigin } from "./invite-origin";
import { claimMessages, claimStatus, normalizeGiftPhone } from "./homeowner-claim";

const TTL_MS = 14 * 24 * 60 * 60 * 1000;

function origin(requestUrl: string, clientOrigin?: string): string {
  return resolveInviteOrigin(requestUrl, clientOrigin, PLATFORM_BASE_URL);
}

/** URL-safe short code for /g/<code> gift links: no look-alike characters. */
const CODE_ALPHABET = Array.from("abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789");
function makeShortCode(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length] ?? "x").join("");
}

/** Create or replace a homeowner claim link. Never sends anything. */
export async function createClaimLinkHandler({ data, context, requestUrl }: {
  data: { clientId: string; origin?: string };
  context: { supabase: any; userId: string };
  requestUrl: string;
}) {
  // RLS as the agent decides whether they may see this client at all.
  const { data: c } = await context.supabase
    .from("lender_portfolio_clients")
    .select("id, portfolio_id, client_name, client_email, client_phone, address_line1, city, state, zip, archived_at, homeowner_id, lender_portfolios!inner(lender_org_id)")
    .eq("id", data.clientId)
    .maybeSingle();
  if (!c || c.archived_at) throw new Error("Client not found.");
  // Assigned-book ownership, checked before any token or revocation.
  const { assertClaimInviteOwner } = await import("./claim-invite-guard");
  await assertClaimInviteOwner(context.supabase, context.userId, (c as any).portfolio_id);
  if (!c.client_email) throw new Error("Add the client's email first — the link is tied to it.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { isSuppressed } = await import("./suppression.server");
  if (await isSuppressed(supabaseAdmin, { email: c.client_email, phone: c.client_phone, street: c.address_line1, zip: c.zip }))
    throw new Error("This person opted out. An invitation can't be created.");
  const orgId = (c as any).lender_portfolios.lender_org_id as string;
  const { signTypedInviteToken } = await import("./invite-token.server");
  const { randomUUID } = await import("crypto");
  // Revoke earlier unclaimed links so only the newest works.
  await supabaseAdmin.from("homeowner_claim_invites").update({ revoked_at: new Date().toISOString() })
    .eq("client_id", c.id).is("claimed_at", null).is("revoked_at", null);
  const nonce = randomUUID();
  const expires = new Date(Date.now() + TTL_MS);
  const { data: row, error } = await supabaseAdmin.from("homeowner_claim_invites").insert({
    client_id: c.id, org_id: orgId, created_by: context.userId,
    email: c.client_email.trim().toLowerCase(), nonce, expires_at: expires.toISOString(),
    link_copied_at: new Date().toISOString(),
  }).select("id").single();
  if (error || !row) throw new Error("Couldn't create the link.");
  const token = signTypedInviteToken({ invitationId: row.id, context: "homeowner_claim", email: c.client_email, nonce, ttlMs: TTL_MS });
  const url = `${origin(requestUrl, data.origin)}/claim?t=${encodeURIComponent(token)}`;
  const { data: prof } = await supabaseAdmin.from("profiles").select("full_name").eq("id", context.userId).maybeSingle();
  return { url, expiresAt: expires.toISOString(), messages: claimMessages({ firstName: (c.client_name ?? "").split(" ")[0] ?? "", agentName: (prof as any)?.full_name ?? "", address: c.address_line1, url }) };
}

const GIFTS = "homeowner_gift_invites";

/**
 * Gift link: a name plus an email or mobile number, no address and no book
 * choice — the sender's own book is resolved from their session. The
 * recipient enters their own address after signing in, and nothing is added
 * to the book when they claim the gift. An email goes out only when the
 * sender asks, through the marketing gate (opt-outs and suppression apply).
 */
export async function createGiftLinkHandler({ data, context, requestUrl }: {
  data: { name: string; email?: string | undefined; phone?: string | undefined; workspace?: "agent" | "lender" | undefined; orgId?: string | undefined; lang?: "en" | "es" | undefined; sendEmail?: boolean | undefined; origin?: string | undefined };
  context: { userId: string };
  requestUrl: string;
}) {
  const email = data.email?.trim().toLowerCase() || null;
  const phone = normalizeGiftPhone(data.phone);
  if (data.phone?.trim() && !phone) throw new Error("Enter a valid 10-digit mobile number.");
  if (!email && !phone) throw new Error("Add an email or a mobile number.");
  if (data.sendEmail && !email) throw new Error("Add an email address to send by email.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  const { resolvePersonalBook } = await import("./personal-book");
  const book = await resolvePersonalBook(admin, context.userId, { orgId: data.orgId, workspace: data.workspace });
  const { isSuppressed } = await import("./suppression.server");
  if (await isSuppressed(admin, { email, phone, street: null, zip: null }))
    throw new Error("This person opted out. An invitation can't be created.");
  const { randomUUID, randomBytes } = await import("crypto");
  // Only the newest unclaimed link for the same person works.
  const earlier = admin.from(GIFTS).update({ revoked_at: new Date().toISOString() })
    .eq("created_by", context.userId).is("claimed_at", null).is("revoked_at", null);
  await (email ? earlier.eq("email", email) : earlier.eq("phone", phone));
  const nonce = randomUUID();
  const expires = new Date(Date.now() + TTL_MS);
  // The link is just a short code: the claim screen re-reads the invitation, so
  // a revoked, replaced, claimed or expired gift still opens nothing.
  let code = makeShortCode(randomBytes(10));
  let row: { id: string } | null = null;
  for (let attempt = 0; attempt < 3 && !row; attempt++) {
    if (attempt > 0) code = makeShortCode(randomBytes(10));
    const { data: inserted, error } = await admin.from(GIFTS).insert({
      portfolio_id: book.id, org_id: book.lender_org_id, created_by: context.userId,
      recipient_name: data.name.trim(), email, phone, nonce, expires_at: expires.toISOString(),
      short_code: code,
    }).select("id").single();
    if (!error && inserted) row = inserted;
  }
  if (!row) throw new Error("Couldn't create the link.");
  const url = `${origin(requestUrl, data.origin)}/g/${code}`;
  const { data: prof } = await admin.from("profiles").select("full_name, email").eq("id", context.userId).maybeSingle();
  const senderName = (prof?.full_name ?? "").toString();
  const firstName = data.name.trim().split(" ")[0] ?? "";
  const { logNetworkEvent } = await import("./network-events.server");
  const log = (action: "gift_invitation_created" | "gift_invitation_emailed", metadata: Record<string, unknown>) =>
    logNetworkEvent(admin, { action, actorUserId: context.userId, orgId: book.lender_org_id, entityType: "gift_invitation", entityId: row.id, metadata });
  await log("gift_invitation_created", { has_email: Boolean(email), has_phone: Boolean(phone), lang: data.lang ?? "en" });

  let emailed: "sent" | "blocked" | "failed" | null = null;
  if (data.sendEmail && email) {
    try {
      const { sendTemplateEmail } = await import("./email-templates/send-email");
      const r = await sendTemplateEmail("gift-invite", email, {
        purpose: "marketing",
        templateData: { senderName, firstName, claimUrl: url, lang: data.lang ?? "en" },
        idempotencyKey: `gift-${row.id}`,
        recipientPhone: phone,
        ...(senderName ? { fromName: `${senderName} via SuCasa` } : {}),
        ...(prof?.email ? { replyTo: prof.email as string } : {}),
      });
      emailed = r.sent ? "sent" : "blocked";
    } catch (e) {
      console.log("[gift-invite] email not sent", e instanceof Error ? e.message : "error");
      emailed = "failed";
    }
    await log("gift_invitation_emailed", { status: emailed });
  }
  return { url, expiresAt: expires.toISOString(), emailed, phone, messages: claimMessages({ firstName, agentName: senderName, address: null, url }) };
}

/** The sender's own gift links, newest first. */
export async function listGiftLinksHandler({ context }: { context: { userId: string } }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  const { data: rows } = await admin.from(GIFTS)
    .select("id, recipient_name, email, phone, created_at, expires_at, revoked_at, claimed_at, connection_outcome, client_id")
    .eq("created_by", context.userId)
    .order("created_at", { ascending: false }).limit(25);
  const list = (rows ?? []) as any[];
  const { data: sent } = list.length
    ? await admin.from("compliance_audit_events").select("entity_id, metadata")
        .eq("action", "gift_invitation_emailed").eq("actor_user_id", context.userId).in("entity_id", list.map((r) => r.id))
    : { data: [] };
  const emailedIds = new Set(((sent ?? []) as any[]).filter((e) => e.metadata?.status === "sent").map((e) => e.entity_id));
  return list.map((r) => {
    const s = claimStatus({ created_at: r.created_at, link_copied_at: r.created_at, expires_at: r.expires_at, revoked_at: r.revoked_at, claimed_at: r.claimed_at, home_confirmed_at: r.claimed_at, home_corrected: false, connection_outcome: r.connection_outcome, activated_at: null });
    return { id: r.id as string, name: r.recipient_name as string, email: (r.email ?? null) as string | null, phone: (r.phone ?? null) as string | null, state: s.state, connection: s.connection, inBook: Boolean(r.client_id), emailed: emailedIds.has(r.id) };
  });
}
