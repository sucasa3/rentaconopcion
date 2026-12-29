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
export async function createClaimLinkHandler({
  data,
  context,
  requestUrl,
}: {
  data: { clientId: string; origin?: string };
  context: { supabase: any; userId: string };
  requestUrl: string;
}) {
  // RLS as the agent decides whether they may see this client at all.
  const { data: c } = await context.supabase
    .from("lender_portfolio_clients")
    .select(
      "id, portfolio_id, client_name, client_email, client_phone, address_line1, city, state, zip, archived_at, homeowner_id, lender_portfolios!inner(lender_org_id)",
    )
    .eq("id", data.clientId)
    .maybeSingle();
  if (!c || c.archived_at) throw new Error("Client not found.");
  // Assigned-book ownership, checked before any token or revocation.
  const { assertClaimInviteOwner } = await import("./claim-invite-guard");
  await assertClaimInviteOwner(context.supabase, context.userId, (c as any).portfolio_id);
  if (!c.client_email) throw new Error("Add the client's email first — the link is tied to it.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { isSuppressed } = await import("./suppression.server");
  if (
    await isSuppressed(supabaseAdmin, {
      email: c.client_email,
      phone: c.client_phone,
      street: c.address_line1,
      zip: c.zip,
    })
  )
    throw new Error("This person opted out. An invitation can't be created.");
  const orgId = (c as any).lender_portfolios.lender_org_id as string;
  const { signTypedInviteToken } = await import("./invite-token.server");
  const { randomUUID } = await import("crypto");
  // Revoke earlier unclaimed links so only the newest works.
  await supabaseAdmin
    .from("homeowner_claim_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("client_id", c.id)
    .is("claimed_at", null)
    .is("revoked_at", null);
  const nonce = randomUUID();
  const expires = new Date(Date.now() + TTL_MS);
  const { data: row, error } = await supabaseAdmin
    .from("homeowner_claim_invites")
    .insert({
      client_id: c.id,
      org_id: orgId,
      created_by: context.userId,
      email: c.client_email.trim().toLowerCase(),
      nonce,
      expires_at: expires.toISOString(),
      link_copied_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !row) throw new Error("Couldn't create the link.");
  const token = signTypedInviteToken({
    invitationId: row.id,
    context: "homeowner_claim",
    email: c.client_email,
    nonce,
    ttlMs: TTL_MS,
  });
  const url = `${origin(requestUrl, data.origin)}/claim?t=${encodeURIComponent(token)}`;
  const { data: prof } = await supabaseAdmin
    .from("profiles")
    .select("full_name")
    .eq("id", context.userId)
    .maybeSingle();
  return {
    url,
    expiresAt: expires.toISOString(),
    messages: claimMessages({
      firstName: (c.client_name ?? "").split(" ")[0] ?? "",
      agentName: (prof as any)?.full_name ?? "",
      address: c.address_line1,
      url,
    }),
  };
}

const GIFTS = "homeowner_gift_invites";

/**
 * Gift link: a name plus an email or mobile number, no address and no book
 * choice — the sender's own book is resolved from their session. The
 * recipient enters their own address after signing in, and nothing is added
 * to the book when they claim the gift. An email goes out only when the
 * sender asks, through the marketing gate (opt-outs and suppression apply).
 */
export async function createGiftLinkHandler({
  data,
  context,
  requestUrl,
}: {
  data: {
    name: string;
    email?: string | undefined;
    phone?: string | undefined;
    workspace?: "agent" | "lender" | undefined;
    orgId?: string | undefined;
    lang?: "en" | "es" | undefined;
    sendEmail?: boolean | undefined;
    origin?: string | undefined;
  };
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
  const book = await resolvePersonalBook(admin, context.userId, {
    orgId: data.orgId,
    workspace: data.workspace,
  });
  const { isSuppressed } = await import("./suppression.server");
  if (await isSuppressed(admin, { email, phone, street: null, zip: null }))
    throw new Error("This person opted out. An invitation can't be created.");
  const { randomUUID, randomBytes } = await import("crypto");
  // Only the newest unclaimed link for the same person works.
  const earlier = admin
    .from(GIFTS)
    .update({ revoked_at: new Date().toISOString() })
    .eq("created_by", context.userId)
    .eq("portfolio_id", book.id)
    .is("claimed_at", null)
    .is("revoked_at", null);
  await (email ? earlier.eq("email", email) : earlier.eq("phone", phone));
  const nonce = randomUUID();
  const expires = new Date(Date.now() + TTL_MS);
  // The link is just a short code: the claim screen re-reads the invitation, so
  // a revoked, replaced, claimed or expired gift still opens nothing.
  let code = makeShortCode(randomBytes(10));
  let row: { id: string } | null = null;
  for (let attempt = 0; attempt < 3 && !row; attempt++) {
    if (attempt > 0) code = makeShortCode(randomBytes(10));
    const { data: inserted, error } = await admin
      .from(GIFTS)
      .insert({
        portfolio_id: book.id,
        org_id: book.lender_org_id,
        created_by: context.userId,
        recipient_name: data.name.trim(),
        email,
        phone,
        nonce,
        expires_at: expires.toISOString(),
        short_code: code,
      })
      .select("id")
      .single();
    if (!error && inserted) row = inserted;
  }
  if (!row) throw new Error("Couldn't create the link.");
  return giftDetails(
    admin,
    context.userId,
    book.lender_org_id,
    row.id,
    data.name,
    email,
    phone,
    expires.toISOString(),
    code,
    origin(requestUrl, data.origin),
    data.lang ?? "en",
    "create",
    !!data.sendEmail,
  );
}

type GiftAction = "reuse" | "resend" | "replace";

export async function manageGiftHandler({
  data,
  context,
  requestUrl,
}: {
  data: {
    id: string;
    action: GiftAction;
    expiresAt: string;
    workspace: "agent" | "lender";
    orgId?: string;
    origin: string;
    lang: "en" | "es";
  };
  context: { userId: string };
  requestUrl: string;
}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  const { data: gift } = await admin
    .from(GIFTS)
    .select("id,portfolio_id,org_id,recipient_name,email,phone,expires_at,short_code,nonce")
    .eq("id", data.id)
    .eq("created_by", context.userId)
    .is("claimed_at", null)
    .is("revoked_at", null)
    .maybeSingle();
  if (
    !gift ||
    Date.parse(gift.expires_at) !== Date.parse(data.expiresAt) ||
    (data.orgId && data.orgId !== gift.org_id)
  )
    throw new Error("Gift unavailable");
  const { assertPersonalBook } = await import("./personal-book");
  const book = await assertPersonalBook(admin, context.userId, gift.portfolio_id);
  const { data: org } = await admin
    .from("lender_orgs")
    .select("id")
    .eq("id", gift.org_id)
    .eq("org_type", data.workspace)
    .maybeSingle();
  if (!org || book.lender_org_id !== gift.org_id) throw new Error("Gift unavailable");
  const { isSuppressed } = await import("./suppression.server");
  if (await isSuppressed(admin, { email: gift.email, phone: gift.phone, street: null, zip: null }))
    throw new Error("Contact blocked");
  let code: string | null = gift.short_code;
  let expiresAt: string = gift.expires_at;
  if (data.action === "replace") {
    // Rotate both credentials in one conditional write. A failed update leaves the old link intact.
    const { randomUUID, randomBytes } = await import("crypto");
    code = makeShortCode(randomBytes(10));
    expiresAt = new Date(Math.max(Date.now() + TTL_MS, Date.parse(expiresAt) + 1)).toISOString();
    const { data: updated } = await admin
      .from(GIFTS)
      .update({ nonce: randomUUID(), short_code: code, expires_at: expiresAt })
      .eq("id", gift.id)
      .eq("created_by", context.userId)
      .eq("nonce", gift.nonce)
      .is("claimed_at", null)
      .is("revoked_at", null)
      .select("id")
      .maybeSingle();
    if (!updated) throw new Error("Gift changed");
  } else if (
    !code ||
    !(Date.parse(expiresAt) > Date.now()) ||
    (data.action === "resend" && !gift.email)
  )
    throw new Error("Gift unavailable");
  return giftDetails(
    admin,
    context.userId,
    gift.org_id,
    gift.id,
    gift.recipient_name,
    gift.email,
    gift.phone,
    expiresAt,
    code,
    origin(requestUrl, data.origin),
    data.lang,
    data.action,
    data.action === "resend",
  );
}

async function giftDetails(
  admin: any,
  userId: string,
  orgId: string,
  id: string,
  name: string,
  email: string | null,
  phone: string | null,
  expiresAt: string,
  code: string,
  base: string,
  lang: "en" | "es",
  action: GiftAction | "create",
  sendEmail: boolean,
) {
  const url = `${base}/g/${code}`;
  const { data: prof } = await admin
    .from("profiles")
    .select("full_name, email")
    .eq("id", userId)
    .maybeSingle();
  const senderName = (prof?.full_name ?? "").toString();
  const firstName = name.trim().split(" ")[0] ?? "";
  const { logNetworkEvent } = await import("./network-events.server");
  const log = (
    action: "gift_invitation_created" | "gift_invitation_emailed",
    metadata: Record<string, unknown>,
  ) =>
    logNetworkEvent(admin, {
      action,
      actorUserId: userId,
      orgId: orgId,
      entityType: "gift_invitation",
      entityId: id,
      metadata,
    });
  if (action === "create" || action === "replace")
    await log("gift_invitation_created", {
      has_email: Boolean(email),
      has_phone: Boolean(phone),
      lang: lang,
    });

  let emailed: "sent" | "blocked" | "failed" | null = null;
  if (sendEmail && email) {
    try {
      const { sendTemplateEmail } = await import("./email-templates/send-email");
      const r = await sendTemplateEmail("gift-invite", email, {
        purpose: "marketing",
        templateData: { senderName, firstName, claimUrl: url, expiresAt, lang },
        idempotencyKey:
          action === "resend"
            ? `gift-${id}-${Date.parse(expiresAt)}-resend-${Math.floor(Date.now() / 60000)}`
            : `gift-${id}`,
        recipientPhone: phone,
        ...(senderName ? { fromName: `${senderName} via SuCasa` } : {}),
        ...(prof?.email ? { replyTo: prof.email as string } : {}),
      });
      emailed = r.sent ? "sent" : "blocked";
    } catch (e) {
      console.log("[gift-invite] email not sent", e instanceof Error ? e.message : "error");
      emailed = "failed";
    }
    await log("gift_invitation_emailed", { status: emailed, version: Date.parse(expiresAt) });
  }
  return {
    id,
    url,
    expiresAt,
    emailed,
    phone,
    messages: claimMessages({ firstName, agentName: senderName, address: null, url, expiresAt }),
  };
}

/** The sender's own gift links, newest first. */
export async function listGiftLinksHandler({
  context,
  data,
}: {
  context: { userId: string };
  data?: { workspace: "agent" | "lender"; orgId?: string };
}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  let query = admin
    .from(GIFTS)
    .select(
      "id, short_code, recipient_name, email, phone, created_at, expires_at, revoked_at, claimed_at, connection_outcome, client_id",
    )
    .eq("created_by", context.userId);
  if (data) {
    const { data: members } = await admin
      .from("lender_members")
      .select("lender_org_id")
      .eq("user_id", context.userId);
    const ids = (members ?? [])
      .map((m: any) => m.lender_org_id)
      .filter((id: string) => !data.orgId || id === data.orgId);
    if (!ids.length) return [];
    const { data: orgs } = await admin
      .from("lender_orgs")
      .select("id")
      .in("id", ids)
      .eq("org_type", data.workspace);
    if (!orgs?.length) return [];
    query = query.in(
      "org_id",
      orgs.map((o: any) => o.id),
    );
  }
  const { data: rows, error } = await query.order("created_at", { ascending: false }).limit(25);
  if (error) throw new Error("Could not load gifts");
  const list = (rows ?? []) as any[];
  const { data: sent } = list.length
    ? await admin
        .from("compliance_audit_events")
        .select("entity_id, metadata")
        .eq("action", "gift_invitation_emailed")
        .eq("actor_user_id", context.userId)
        .in(
          "entity_id",
          list.map((r) => r.id),
        )
    : { data: [] };
  const deliveries = ((sent ?? []) as any[]).filter((e) => e.metadata?.status === "sent");
  return list.map((r) => {
    const s = claimStatus({
      created_at: r.created_at,
      link_copied_at: r.created_at,
      expires_at: r.expires_at,
      revoked_at: r.revoked_at,
      claimed_at: r.claimed_at,
      home_confirmed_at: r.claimed_at,
      home_corrected: false,
      connection_outcome: r.connection_outcome,
      activated_at: null,
    });
    return {
      id: r.id as string,
      name: r.recipient_name as string,
      email: (r.email ?? null) as string | null,
      phone: (r.phone ?? null) as string | null,
      state: s.state,
      connection: s.connection,
      inBook: Boolean(r.client_id),
      expiresAt: r.expires_at as string,
      hasCode: Boolean(r.short_code),
      emailed: deliveries.some(
        (e) =>
          e.entity_id === r.id &&
          (e.metadata.version === Date.parse(r.expires_at) ||
            (e.metadata.version == null &&
              Date.parse(r.expires_at) <= Date.parse(r.created_at) + TTL_MS)),
      ),
    };
  });
}
