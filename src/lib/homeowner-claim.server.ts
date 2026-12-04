/**
 * Homeowner claim flow, shared by a professional's own link ("homeowner_claim")
 * and campaign links ("campaign_claim"). The token's context selects the stored
 * invitation, so one kind of link can never be replayed as the other.
 */
type Admin = any;

export async function loadInvite(admin: Admin, token: string) {
  const { verifyTypedInviteToken } = await import("./invite-token.server");
  const v = verifyTypedInviteToken(token);
  if (!v.ok) return { error: v.reason === "expired" ? "expired" : "invalid" } as const;
  if (v.claims.context === "campaign_claim") {
    const { loadCampaignInvite } = await import("./invitation-campaign.server");
    return loadCampaignInvite(admin, v.claims);
  }
  if (v.claims.context !== "homeowner_claim") return { error: "invalid" } as const;
  const { data: inv } = await admin.from("homeowner_claim_invites").select("*").eq("id", v.claims.invitationId).maybeSingle();
  if (!inv || inv.nonce !== v.claims.nonce || inv.email !== v.claims.email) return { error: "invalid" } as const;
  if (inv.revoked_at) return { error: "replaced" } as const;
  if (!inv.claimed_at && new Date(inv.expires_at).getTime() < Date.now()) return { error: "expired" } as const;
  const { data: c } = await admin.from("lender_portfolio_clients")
    .select("id, client_name, address_line1, city, state, zip, homeowner_id, archived_at").eq("id", inv.client_id).maybeSingle();
  if (!c || c.archived_at) return { error: "invalid" } as const;
  const { data: prof } = await admin.from("profiles").select("full_name").eq("id", inv.created_by).maybeSingle();
  return { inv, client: c as { id: string | null; client_name: string | null; address_line1: string | null; city: string | null; state: string | null; zip: string | null; homeowner_id: string | null }, agentName: ((prof as any)?.full_name ?? "Your agent") as string, table: "homeowner_claim_invites" as const } as const;
}

function maskEmail(e: string) {
  const [u, d] = e.split("@");
  return `${(u ?? "").slice(0, 2)}•••@${d ?? ""}`;
}

/** Public: generic preview only — first name, sender, masked email. No street address before the recipient is verified. */
export async function claimPreview(admin: Admin, token: string) {
  const r = await loadInvite(admin, token);
  if ("error" in r) return { ok: false as const, reason: r.error };
  return {
    ok: true as const,
    firstName: (r.client.client_name ?? "").split(" ")[0] ?? "",
    agentName: r.agentName,
    email: r.inv.email as string,
    maskedEmail: maskEmail(r.inv.email),
    claimed: Boolean(r.inv.claimed_at),
    /** False for firm-direct campaign links: there is no professional to connect with. */
    connectable: Boolean(r.client.id),
  };
}

async function verifiedRecipient(admin: Admin, userId: string, inv: any) {
  const { data: u } = await admin.auth.admin.getUserById(userId);
  if (!u?.user?.email_confirmed_at || u.user.email?.toLowerCase() !== inv.email) return "email_mismatch" as const;
  if (inv.claimed_by && inv.claimed_by !== userId) return "already_claimed" as const;
  return null;
}

/** Address on file, only for the verified intended recipient. */
export async function claimAddress(admin: Admin, token: string, userId: string) {
  const r = await loadInvite(admin, token);
  if ("error" in r) return { ok: false as const, reason: r.error };
  const blocked = await verifiedRecipient(admin, userId, r.inv);
  if (blocked) return { ok: false as const, reason: blocked };
  return { ok: true as const, address: [r.client.address_line1, r.client.city, r.client.state, r.client.zip].filter(Boolean).join(", ") };
}

/** Claim with a verified session whose email matches the invitation. */
export async function claimHome(admin: Admin, userId: string, data: { token: string; homeCorrect: boolean; correctedAddress?: string | undefined; connect?: "accept" | "decline" | undefined }) {
  const r = await loadInvite(admin, data.token);
  if ("error" in r) return { ok: false as const, reason: r.error };
  const { inv, client } = r;
  const blocked = await verifiedRecipient(admin, userId, inv);
  if (blocked) return { ok: false as const, reason: blocked };
  if (!data.homeCorrect && !data.correctedAddress) return { ok: false as const, reason: "need_address" as const };

  // Firm-direct links have no professional: nothing is connected and no book is touched.
  let outcome: "accepted" | "declined" | "conflict" | null = null;
  if (client.id) {
    outcome = data.connect === "accept" ? "accepted" : "declined";
    if (outcome === "accepted") {
      if (client.homeowner_id && client.homeowner_id !== userId) outcome = "conflict";
      else if (!client.homeowner_id) {
        // Only fill an empty link — never overwrite an existing one.
        const { data: upd } = await admin.from("lender_portfolio_clients").update({ homeowner_id: userId })
          .eq("id", client.id).is("homeowner_id", null).select("id");
        if (!upd?.length) outcome = "conflict";
      }
    }
  }
  const now = new Date().toISOString();
  await admin.from(r.table).update({
    claimed_at: inv.claimed_at ?? now, claimed_by: userId,
    home_confirmed_at: data.homeCorrect ? now : null,
    home_corrected: !data.homeCorrect,
    corrected_address: data.homeCorrect ? null : data.correctedAddress,
    connection_outcome: outcome,
  }).eq("id", inv.id);

  // Prefill the Home Record only when the homeowner has none yet (existing accounts keep theirs).
  if (data.homeCorrect) {
    const { data: hp } = await admin.from("home_profiles").select("id").eq("user_id", userId).maybeSingle();
    if (!hp) {
      const address = [client.address_line1, client.city, client.state, client.zip].filter(Boolean).join(", ");
      await admin.from("home_profiles").insert({ user_id: userId, address } as any);
    }
  }
  return { ok: true as const, outcome, homeConfirmed: data.homeCorrect };
}
