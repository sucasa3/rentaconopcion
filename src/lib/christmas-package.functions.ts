import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { PublicPackage } from "./christmas-package";

// Public: the offer pages and the buyer's return page. No sign-in is needed to
// buy; nothing here returns a buyer's contact details.

/** Package cards. An empty list means the page falls back to "Email Neil". */
export const getChristmasPackages = createServerFn({ method: "GET" }).handler(async (): Promise<PublicPackage[]> => {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { listPackages } = await import("./christmas-package.server");
    return await listPackages(supabaseAdmin);
  } catch (e) {
    console.error("[christmas-package] packages unavailable", e);
    return [];
  }
});

export const startPackageCheckout = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => z.object({
    packageKey: z.string().trim().min(1).max(40),
    audience: z.enum(["lender", "closing"]),
    officeType: z.enum(["title", "attorney"]).optional(),
    buyerName: z.string().trim().min(2).max(120),
    buyerEmail: z.string().trim().email().max(200),
    officeName: z.string().trim().min(2).max(160),
    language: z.enum(["en", "es"]),
  }).parse(i))
  .handler(async ({ data }) => {
    const { christmasOfferEnded } = await import("./christmas-offer-content");
    if (christmasOfferEnded(new Date())) return { ok: false as const, reason: "ended" as const };
    // The office type follows the page the buyer came from; only the closing page offers a choice.
    const officeType = data.audience === "lender" ? ("lender" as const) : data.officeType;
    if (!officeType) return { ok: false as const, reason: "office_type" as const };
    const { getRequestHeader } = await import("@tanstack/react-start/server");
    const { isPreviewHost } = await import("./stripe-mode");
    const host = getRequestHeader("x-forwarded-host") ?? getRequestHeader("host") ?? null;
    const origin = host && isPreviewHost(host)
      ? `${host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https"}://${host}`
      : (process.env["SITE_URL"] ?? "https://sucasa.com").replace(/\/$/, "");
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { currentStripeMode } = await import("./billing.server");
      const { createPackageCheckout } = await import("./christmas-package.server");
      const { url } = await createPackageCheckout(supabaseAdmin, {
        packageKey: data.packageKey, officeType, buyerName: data.buyerName, buyerEmail: data.buyerEmail,
        officeName: data.officeName, language: data.language, origin, mode: await currentStripeMode(),
      });
      return { ok: true as const, url };
    } catch (e) {
      console.error("[christmas-package] checkout failed", e);
      return { ok: false as const, reason: "unavailable" as const };
    }
  });

/** The buyer's return page. The payment page's own session id is the only key; the answer comes from what the webhook recorded. */
export const getPackageOrderConfirmation = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => z.object({ sessionId: z.string().regex(/^cs_[A-Za-z0-9_]{10,200}$/) }).parse(i))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getPackageConfirmation } = await import("./christmas-package.server");
    return getPackageConfirmation(supabaseAdmin, data.sessionId);
  });

// Admin only.
async function adminClient(supabase: any, userId: string) {
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!isAdmin) throw new Error("Forbidden: admin access required");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

export const listPackagePurchases = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await adminClient(context.supabase, context.userId);
    const { listPackageOrders } = await import("./christmas-package.server");
    return listPackageOrders(admin);
  });

/** Sends the onboarding email again after a failure. The provider sees the same key, so the buyer never gets two. */
export const retryPackageOnboardingEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const admin = await adminClient(context.supabase, context.userId);
    const { sendPackageOnboardingEmail } = await import("./christmas-package.server");
    return { result: await sendPackageOnboardingEmail(admin, data.id, { retry: true }) };
  });

/** Moves a paid purchase (and its campaign) to an office that already exists. */
export const assignPackagePurchaseOffice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid(), firmId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const admin = await adminClient(context.supabase, context.userId);
    const { error } = await admin.rpc("assign_invitation_package_order_office", { _order_id: data.id, _firm_id: data.firmId });
    if (error) {
      const m = error.message ?? "";
      throw new Error(/homeowner list/.test(m) ? "This purchase already has a homeowner list, so it stays with its office."
        : /office type/.test(m) ? "Set the office type on that office first." : "Couldn't move the purchase.");
    }
    return { ok: true as const };
  });
