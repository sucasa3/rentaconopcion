import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { claimStatus } from "./homeowner-claim";
import {
  createClaimLinkHandler,
  createGiftLinkHandler,
  manageGiftHandler,
  listGiftLinksHandler,
} from "./homeowner-claim-create";

/** Agent: create (or reuse) a claim link for a client in a book they can see. Never sends anything. */
export const createClaimLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { clientId: string; origin?: string }) =>
    z.object({ clientId: z.string().uuid(), origin: z.string().max(200).optional() }).parse(i),
  )
  .handler(async ({ data, context }) =>
    createClaimLinkHandler({ data, context, requestUrl: getRequest().url }),
  );

/** Agent: latest invitation status for a client. */
export const getClaimStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { clientId: string }) => z.object({ clientId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: c } = await context.supabase
      .from("lender_portfolio_clients")
      .select("id")
      .eq("id", data.clientId)
      .maybeSingle();
    if (!c) throw new Error("Client not found.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: r } = await supabaseAdmin
      .from("homeowner_claim_invites")
      .select(
        "created_at, link_copied_at, expires_at, revoked_at, claimed_at, home_confirmed_at, home_corrected, connection_outcome, activated_at",
      )
      .eq("client_id", c.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return claimStatus(r ?? null);
  });

/** Public: generic preview only — first name, sender, masked email. No street address before the recipient is verified. */
export const getClaimPreview = createServerFn({ method: "POST" })
  .inputValidator((i: { token: string }) =>
    z.object({ token: z.string().min(10).max(2000) }).parse(i),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { claimPreview } = await import("./homeowner-claim.server");
    return claimPreview(supabaseAdmin, data.token);
  });

/** Homeowner: address on file, only for the verified intended recipient. */
export const getClaimAddress = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { token: string }) =>
    z.object({ token: z.string().min(10).max(2000) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { claimAddress } = await import("./homeowner-claim.server");
    return claimAddress(supabaseAdmin, data.token, context.userId);
  });

/** Homeowner: claim with a verified session whose email matches the invitation. */
export const claimHomeowner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        token: z.string().min(10).max(2000),
        homeCorrect: z.boolean(),
        existingHome: z.string().trim().min(1).max(1000).optional(),
        correctedAddress: z.string().trim().max(300).optional(),
        connect: z.enum(["accept", "decline"]).optional(),
        address: z
          .object({
            street: z.string().trim().max(240),
            city: z.string().trim().max(120),
            state: z.string().trim().max(40),
            zip: z.string().trim().max(20),
          })
          .optional(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { claimHome } = await import("./homeowner-claim.server");
    return claimHome(supabaseAdmin, context.userId, data);
  });

/** Professional: gift link from a name plus an email or mobile number. Never sends anything. */
export const createGiftInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        name: z.string().trim().min(1).max(160),
        email: z.string().trim().email().max(200).optional().or(z.literal("")),
        phone: z.string().trim().max(40).optional(),
        workspace: z.enum(["agent", "lender"]).optional(),
        orgId: z.string().uuid().optional(),
        lang: z.enum(["en", "es"]).optional(),
        sendEmail: z.boolean().optional(),
        origin: z.string().max(200).optional(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) =>
    createGiftLinkHandler({ data, context, requestUrl: getRequest().url }),
  );

export const manageGiftInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        action: z.enum(["reuse", "replace", "resend"]),
        expiresAt: z.string().datetime({ offset: true }),
        workspace: z.enum(["agent", "lender"]),
        orgId: z.string().uuid().optional(),
        origin: z.string().url().max(200),
        lang: z.enum(["en", "es"]),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) =>
    manageGiftHandler({ data, context, requestUrl: getRequest().url }),
  );

/** Professional: their own gift links. */
export const listGiftInvites = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({ workspace: z.enum(["agent", "lender"]), orgId: z.string().uuid().optional() })
      .parse(i),
  )
  .handler(async ({ context, data }) => listGiftLinksHandler({ context, data }));

/** Public: turn a short /g/<code> gift link into the claim token it opens. */
export const resolveGiftLink = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => z.object({ code: z.string().trim().min(4).max(24) }).parse(i))
  .handler(async ({ data }) => {
    const { resolveGiftCodeHandler } = await import("./gift-link.server");
    return resolveGiftCodeHandler(data);
  });
