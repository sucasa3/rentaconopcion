import { resolveInviteOrigin } from "./invite-origin";
import { claimMessages, claimStatus, giftTokenSubject, normalizeGiftPhone } from "./homeowner-claim";

const TTL_MS = 14 * 24 * 60 * 60 * 1000;

function origin(requestUrl: string, clientOrigin?: string): string {
  return resolveInviteOrigin(requestUrl, clientOrigin, process.env["SITE_URL"] ?? "https://sucasa.com");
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
 * Gift link: a name plus an email or mobile number, no address. The recipient
 * enters their own address after signing in. Never sends anything and adds
 * nothing to the book until the recipient chooses to connect.
 */
export async function createGiftLinkHandler({ data, context, requestUrl }: {
  data: { portfolioId: string; name: string; email?: string | undefined; phone?: string | undefined; origin?: string | undefined };
  context: { supabase: any; userId: string };
  requestUrl: string;
}) {
  const { assertClaimInviteOwner } = await import("./claim-invite-guard");
  await assertClaimInviteOwner(context.supabase, context.userId, data.portfolioId);
  const { data: book } = await context.supabase.from("lender_portfolios").select("lender_org_id").eq("id", data.portfolioId).maybeSingle();
  if (!book) throw new Error("Client book not found.");
  const email = data.email?.trim().toLowerCase() || null;
  const phone = normalizeGiftPhone(data.phone);
  if (data.phone?.trim() && !phone) throw new Error("Enter a valid 10-digit mobile number.");
  if (!email && !phone) throw new Error("Add an email or a mobile number.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  const { isSuppressed } = await import("./suppression.server");
  if (await isSuppressed(admin, { email, phone, street: null, zip: null }))
    throw new Error("This person opted out. An invitation can't be created.");
  const { signTypedInviteToken } = await import("./invite-token.server");
  const { randomUUID } = await import("crypto");
  // Only the newest unclaimed link for the same person works.
  const earlier = admin.from(GIFTS).update({ revoked_at: new Date().toISOString() })
    .eq("created_by", context.userId).eq("portfolio_id", data.portfolioId).is("claimed_at", null).is("revoked_at", null);
  await (email ? earlier.eq("email", email) : earlier.eq("phone", phone));
  const nonce = randomUUID();
  const expires = new Date(Date.now() + TTL_MS);
  const { data: row, error } = await admin.from(GIFTS).insert({
    portfolio_id: data.portfolioId, org_id: book.lender_org_id, created_by: context.userId,
    recipient_name: data.name.trim(), email, phone, nonce, expires_at: expires.toISOString(),
  }).select("id").single();
  if (error || !row) throw new Error("Couldn't create the link.");
  const token = signTypedInviteToken({ invitationId: row.id, context: "gift_claim", email: giftTokenSubject({ email, phone }), nonce, ttlMs: TTL_MS });
  const url = `${origin(requestUrl, data.origin)}/claim?t=${encodeURIComponent(token)}`;
  const { data: prof } = await admin.from("profiles").select("full_name").eq("id", context.userId).maybeSingle();
  return { url, expiresAt: expires.toISOString(), messages: claimMessages({ firstName: data.name.trim().split(" ")[0] ?? "", agentName: prof?.full_name ?? "", address: null, url }) };
}

/** The sender's own gift links for one book, newest first. */
export async function listGiftLinksHandler({ data, context }: { data: { portfolioId: string }; context: { userId: string } }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: rows } = await (supabaseAdmin as any).from(GIFTS)
    .select("id, recipient_name, email, phone, created_at, expires_at, revoked_at, claimed_at, connection_outcome, client_id")
    .eq("created_by", context.userId).eq("portfolio_id", data.portfolioId)
    .order("created_at", { ascending: false }).limit(25);
  return ((rows ?? []) as any[]).map((r) => {
    const s = claimStatus({ created_at: r.created_at, link_copied_at: r.created_at, expires_at: r.expires_at, revoked_at: r.revoked_at, claimed_at: r.claimed_at, home_confirmed_at: r.claimed_at, home_corrected: false, connection_outcome: r.connection_outcome, activated_at: null });
    return { id: r.id as string, name: r.recipient_name as string, email: (r.email ?? null) as string | null, phone: (r.phone ?? null) as string | null, state: s.state, connection: s.connection, inBook: Boolean(r.client_id) };
  });
}
