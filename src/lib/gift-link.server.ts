/**
 * Short gift links: `/g/<code>` opens the same claim flow as the long signed
 * `/claim?t=...` link. The code is only a lookup key — the claim screen still
 * re-reads the invitation and rejects a revoked, replaced, claimed or expired
 * gift, so resolving a code here grants nothing on its own.
 */
const TTL_MS = 14 * 24 * 60 * 60 * 1000;

export async function resolveGiftCodeHandler({ code }: { code: string }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: inv } = await (supabaseAdmin as any)
    .from("homeowner_gift_invites")
    .select("id, nonce, email, phone")
    .eq("short_code", code)
    .maybeSingle();
  if (!inv) return { ok: false as const, reason: "not_found" as const };

  const { signTypedInviteToken } = await import("./invite-token.server");
  const { giftTokenSubject } = await import("./homeowner-claim");
  const token = signTypedInviteToken({
    invitationId: inv.id,
    context: "gift_claim",
    email: giftTokenSubject({ email: inv.email ?? null, phone: inv.phone ?? null }),
    nonce: inv.nonce,
    ttlMs: TTL_MS,
  });
  return { ok: true as const, token };
}
