import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { claimStatus } from "./homeowner-claim";
import { createClaimLinkHandler } from "./homeowner-claim-create";

/** Agent: create (or reuse) a claim link for a client in a book they can see. Never sends anything. */
export const createClaimLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { clientId: string; origin?: string }) => z.object({ clientId: z.string().uuid(), origin: z.string().max(200).optional() }).parse(i))
  .handler(async ({ data, context }) => createClaimLinkHandler({ data, context, requestUrl: getRequest().url }));

/** Agent: latest invitation status for a client. */
export const getClaimStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { clientId: string }) => z.object({ clientId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: c } = await context.supabase.from("lender_portfolio_clients").select("id").eq("id", data.clientId).maybeSingle();
    if (!c) throw new Error("Client not found.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: r } = await supabaseAdmin.from("homeowner_claim_invites")
      .select("created_at, link_copied_at, expires_at, revoked_at, claimed_at, home_confirmed_at, home_corrected, connection_outcome, activated_at")
      .eq("client_id", c.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    return claimStatus(r ?? null);
  });

/** Public: generic preview only — first name, sender, masked email. No street address before the recipient is verified. */
export const getClaimPreview = createServerFn({ method: "POST" })
  .inputValidator((i: { token: string }) => z.object({ token: z.string().min(10).max(2000) }).parse(i))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { claimPreview } = await import("./homeowner-claim.server");
    return claimPreview(supabaseAdmin, data.token);
  });

/** Homeowner: address on file, only for the verified intended recipient. */
export const getClaimAddress = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { token: string }) => z.object({ token: z.string().min(10).max(2000) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { claimAddress } = await import("./homeowner-claim.server");
    return claimAddress(supabaseAdmin, data.token, context.userId);
  });

/** Homeowner: claim with a verified session whose email matches the invitation. */
export const claimHomeowner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    token: z.string().min(10).max(2000),
    homeCorrect: z.boolean(),
    correctedAddress: z.string().trim().max(300).optional(),
    connect: z.enum(["accept", "decline"]).optional(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { claimHome } = await import("./homeowner-claim.server");
    return claimHome(supabaseAdmin, context.userId, data);
  });
