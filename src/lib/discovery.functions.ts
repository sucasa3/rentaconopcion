import { lenderTopic } from "./matchup-actions";
/**
 * Free Lender Opportunity Discovery — callable server functions.
 *
 * Every read goes through the canonical lender access gate, so Discovery can
 * never show more than the paid product would. Uploading a past-client list
 * grants no access to any homeowner: the homeowner's own permissions remain
 * the only authority for anything homeowner-level.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  DISCOVERY_ALLOWANCE,
  DISCOVERY_REVEAL_LIMIT,
  GROUP_BLURB,
  GROUP_LABEL,
  headline,
  reviewGroupOf,
  supportingLine,
  summarize,
  type DiscoveryGroup,
} from "./discovery";

/** Create (or reuse) the lender's Discovery workspace. Never grants access. */
export const startDiscovery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        // Anonymous language selection carried through signup → profile.
        language: z.enum(["en", "es"]).optional(),
        // Used only when a new organization is created; existing orgs keep their name.
        companyName: z.string().trim().max(120).optional(),
      })
      .parse(i ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { assertProEmailVerified } = await import("./pro-email-verification.server");
    await assertProEmailVerified(context.userId, context.claims);
    const { ensureDiscoveryWorkspace } = await import("./discovery.server");
    const email = (context.claims as any)?.email ?? null;
    const ws = await ensureDiscoveryWorkspace(context.userId, {
      email,
      companyName: data.companyName || null,
    });

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.language) {
      await supabaseAdmin
        .from("profiles")
        .update({ language: data.language })
        .eq("id", context.userId)
        .then(() => undefined, () => undefined);
    }
    const { logNetworkEvent } = await import("./network-events.server");
    await logNetworkEvent(supabaseAdmin, {
      action: "lender_discovery_started",
      actorUserId: context.userId,
      orgId: ws.orgId,
      entityType: "lender_discovery",
      entityId: ws.discoveryId,
    }).catch(() => undefined);

    return ws;
  });

const UploadSchema = z.object({
  csv: z.string().min(10).max(2_000_000),
});

/** Upload a past-client export. The allowance is spent on properties, not rows. */
export const uploadDiscoveryCsv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => UploadSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { ensureDiscoveryWorkspace, intakeDiscoveryCsv } = await import("./discovery.server");
    const email = (context.claims as any)?.email ?? null;
    const ws = await ensureDiscoveryWorkspace(context.userId, { email });

    const outcome = await intakeDiscoveryCsv({
      userId: context.userId,
      discoveryId: ws.discoveryId,
      portfolioId: ws.portfolioId,
      orgId: ws.orgId,
      email,
      csv: data.csv,
    });

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { logNetworkEvent } = await import("./network-events.server");
    await logNetworkEvent(supabaseAdmin, {
      action: "lender_discovery_uploaded",
      actorUserId: context.userId,
      orgId: ws.orgId,
      entityType: "lender_discovery",
      entityId: ws.discoveryId,
      metadata: { accepted: outcome.accepted, excluded: outcome.excluded },
    }).catch(() => undefined);

    return { ...outcome, allowance: DISCOVERY_ALLOWANCE };
  });

/**
 * Move the Discovery forward one step: enrich a batch of properties from the
 * shared cache/providers, then finalize once the queue for this book is clear.
 * The UI polls this so the lender sees honest progress.
 */
export const advanceDiscovery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { ensureDiscoveryWorkspace, finalizeDiscovery } = await import("./discovery.server");
    const ws = await ensureDiscoveryWorkspace(context.userId, {
      email: (context.claims as any)?.email ?? null,
    });

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runEnrichmentTick } = await import("./enrichment.server");

    const { data: clients } = await supabaseAdmin
      .from("lender_portfolio_clients")
      .select("id")
      .eq("portfolio_id", ws.portfolioId)
      .is("archived_at", null);
    const total = (clients ?? []).length;
    if (!total) return { status: "awaiting_upload" as const, done: 0, total: 0 };

    const tick = await runEnrichmentTick({ batchSize: 15 });

    const { count: pending } = await supabaseAdmin
      .from("property_enrichment_queue")
      .select("id", { count: "exact", head: true })
      .eq("portfolio_id", ws.portfolioId)
      .in("status", ["queued", "processing"]);

    const remaining = pending ?? 0;
    // Finish when the queue for this book is clear, or when the provider budget
    // pauses work — we never hold the lender in a spinner we cannot clear.
    if (remaining === 0 || tick.paused) {
      await finalizeDiscovery({
        discoveryId: ws.discoveryId,
        portfolioId: ws.portfolioId,
        orgId: ws.orgId,
        readTopReviews: async () => {
          const { readLenderWorkspace } = await import("./lender-workspace.server");
          const lw = await readLenderWorkspace(context.supabase, context.userId, { orgId: ws.orgId });
          const m = new Map<string, string>();
          for (const c of (lw?.book ?? []) as any[]) {
            const t = c.reviews?.[0]?.type;
            if (c.portfolioId === ws.portfolioId && t) m.set(c.id, t);
          }
          return m;
        },
      });
      return { status: "complete" as const, done: total, total, paused: tick.paused ?? null };
    }

    return {
      status: "processing" as const,
      done: Math.max(0, total - remaining),
      total,
      paused: null,
    };
  });

/**
 * The Discovery snapshot: the headline count, a mutually exclusive breakdown,
 * and the unlocked opportunities in full. Only opportunities that already meet
 * the canonical quality bar are unlocked — the bar is never lowered to fill
 * five slots.
 */
export const getDiscovery = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: memberships } = await context.supabase
      .from("lender_members")
      .select("lender_org_id")
      .eq("user_id", context.userId);
    const orgIds = (memberships ?? []).map((m: any) => m.lender_org_id);
    if (!orgIds.length) return null;

    const { data: run } = await supabaseAdmin
      .from("lender_discoveries")
      .select(
        "id, org_id, portfolio_id, status, allowance, submitted_rows, invalid_rows, duplicate_rows, over_allowance_rows, unique_properties, opportunity_clients, revealed_count, completed_at, risk_flags",
      )
      .in("org_id", orgIds)
      .maybeSingle();
    if (!run) return null;

    const { data: results } = await supabaseAdmin
      .from("lender_discovery_results")
      .select("portfolio_client_id, primary_category, primary_group, score, rank, revealed")
      .eq("discovery_id", (run as any).id)
      .order("rank", { ascending: true });

    const ranked = ((results ?? []) as any[]).map((r) => ({
      portfolioClientId: r.portfolio_client_id,
      opportunityId: null,
      primaryCategory: r.primary_category,
      primaryGroup: r.primary_group as DiscoveryGroup,
      score: r.score,
      strength: r.score >= 70 ? "strong" : r.score >= 45 ? "moderate" : "emerging",
      rank: r.rank,
      revealEligible: r.revealed,
    }));

    const summary = summarize((run as any).unique_properties ?? 0, ranked);

    // Unlocked detail, read through the canonical access gate.
    const revealedIds = new Set(
      ((results ?? []) as any[]).filter((r) => r.revealed).map((r) => r.portfolio_client_id),
    );
    let revealed: any[] = [];
    if (revealedIds.size) {
      const { readLenderWorkspace, eligibleForDiscoveryOutcome } = await import("./lender-workspace.server");
      const ws = await readLenderWorkspace(context.supabase, context.userId, {
        orgId: (run as any).org_id,
      });
      // Due administrative steps can enter the queue even when prospecting is suppressed.
      const eligible = new Set(
        ws?.queue.filter(eligibleForDiscoveryOutcome).map((c) => c.id),
      );
      revealed = ((ws?.book ?? []) as any[])
        .filter((c) => revealedIds.has(c.id))
        .map((c) => {
          const canSuggest = eligible.has(c.id);
          const row = ((results ?? []) as any[]).find((r) => r.portfolio_client_id === c.id);
          return {
            id: c.id,
            canSuggest,
            lastOutcome: c.lastOutcome?.stage ?? null,
            nextStepDueAt: canSuggest ? c.openNextStep?.dueAt ?? null : null,
            topic: canSuggest ? lenderTopic(c.reviews?.[0]?.type) : null,
            name: c.name,
            address: c.address,
            whyToday: c.whyToday,
            reasons: (c.reviews?.[0]?.why ?? []) as string[],
            categoryLabel: (c.reviews?.[0]?.label ?? null) as string | null,
            // Up to 2 other lender-visible reasons from a different group, as
            // context for the same conversation. Order and primary unchanged.
            alsoReasons: ((c.reviews ?? []) as any[])
              .slice(1)
              .filter(
                (r) =>
                  reviewGroupOf(r.type) !== reviewGroupOf(c.reviews[0].type) && r.why?.length,
              )
              .slice(0, 2)
              .map((r) => ({ label: r.label as string, why: String(r.why[r.why.length - 1]) })),
            phone: c.phone ?? null,
            email: c.email ?? null,
            estimatedBalanceCents: c.estimatedBalanceCents,
            recordedRatePct: c.recordedRatePct ?? null,
            equityInferredNoLien: Boolean(c.equityInferredNoLien),
            objective: canSuggest ? c.objective : null,
            opener: canSuggest ? c.opener : null,
            channels: c.channels,
            channelReasons: c.channelReasons,
            estimatedValueCents: c.estimatedValueCents,
            estimatedEquityCents: c.estimatedEquityCents,
            estimatedLtvPct: c.estimatedLtvPct,
            loanAgeYears: c.loanAgeYears,
            dataGap: c.dataGap,
            primaryGroup: row?.primary_group ?? "other",
            rank: row?.rank ?? 99,
          };
        })
        .sort((a, b) => a.rank - b.rank);
    }

    // Pricing and activation state come from configuration, never hard-coded.
    const [{ data: tiers }, { data: org }] = await Promise.all([
      supabaseAdmin.from("plan_tiers").select("key, price_cents").in("key", ["mlo_growth_launch", "mlo_growth_v2"]),
      supabaseAdmin
        .from("lender_orgs")
        .select("subscription_status")
        .eq("id", (run as any).org_id)
        .maybeSingle(),
    ]);
    const priceOf = (k: string) =>
      ((tiers ?? []) as any[]).find((t) => t.key === k)?.price_cents ?? null;
    const activated = ["active", "trialing"].includes((org as any)?.subscription_status ?? "");

    // The run is one per org and may point at another officer's book; the
    // caller's own assigned book is the one uploads and processing use.
    const { data: ownBook } = await supabaseAdmin
      .from("lender_portfolios")
      .select("id")
      .eq("lender_org_id", (run as any).org_id)
      .eq("assigned_user_id", context.userId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    const bookId: string = (ownBook as any)?.id ?? (run as any).portfolio_id;
    // Results are computed over the whole book, not only the latest upload.
    const { count: bookHomes } = await supabaseAdmin
      .from("lender_portfolio_clients")
      .select("id", { count: "exact", head: true })
      .eq("portfolio_id", bookId)
      .is("archived_at", null);

    // Saved is not analyzed: count homes with a property record on file, and
    // contacts kept without an address, separately.
    const [{ count: bookAnalyzed }, { count: bookContacts }] = await Promise.all([
      supabaseAdmin.from("lender_portfolio_clients").select("id", { count: "exact", head: true })
        .eq("portfolio_id", bookId).is("archived_at", null).not("last_intel_refreshed_at", "is", null),
      supabaseAdmin.from("upload_staged_rows").select("id", { count: "exact", head: true })
        .eq("book_id", bookId).eq("outcome", "contact_only").is("promoted_at", null),
    ]);
    const lastUpload = ((run as any).risk_flags?.last_upload ?? {}) as Record<string, any>;

    return {
      discoveryId: (run as any).id,
      bookHomes: bookHomes ?? 0,
      bookAnalyzed: bookAnalyzed ?? null,
      bookContacts: bookContacts ?? 0,
      uploadContacts: lastUpload.contacts_saved ?? 0,
      uploadRows: Array.isArray(lastUpload.rows) ? lastUpload.rows : null,
      uploadTotalRows: typeof lastUpload.total_rows === "number" ? lastUpload.total_rows : null,
      uploadedHomes: (run as any).unique_properties ?? 0,
      portfolioId: bookId,
      activated,
      pricing: { pilotCents: priceOf("mlo_growth_launch"), growthCents: priceOf("mlo_growth_v2") },
      orgId: (run as any).org_id,
      status: (run as any).status as string,
      allowance: (run as any).allowance ?? DISCOVERY_ALLOWANCE,
      excluded: {
        invalid: (run as any).invalid_rows ?? 0,
        duplicate: (run as any).duplicate_rows ?? 0,
        overAllowance: (run as any).over_allowance_rows ?? 0,
        submitted: (run as any).submitted_rows ?? 0,
      },
      summary,
      headline: headline(summary),
      supporting: supportingLine(summary),
      groups: (Object.keys(GROUP_LABEL) as DiscoveryGroup[])
        .map((g) => ({
          key: g,
          label: GROUP_LABEL[g],
          blurb: GROUP_BLURB[g],
          count: summary.byGroup[g],
        }))
        .filter((g) => g.count > 0),
      revealed,
      revealLimit: DISCOVERY_REVEAL_LIMIT,
      completedAt: (run as any).completed_at ?? null,
    };
  });

const PilotSchema = z.object({ returnUrl: z.string().url(), language: z.enum(["en", "es"]).optional() });

/**
 * The MLO Growth 90-day launch offer: $397 charged now, then MLO Growth at $149/month once the
 * ninety days end. Both line items are in the same Stripe Checkout session so
 * the lender explicitly authorizes the future subscription, sees both amounts
 * before paying, and can cancel during the pilot.
 */
export const startPilotCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => PilotSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { data: memberships } = await context.supabase
      .from("lender_members")
      .select("lender_org_id, role")
      .eq("user_id", context.userId);
    const owner = (memberships ?? []).find((m: any) => m.role === "owner");
    if (!owner) throw new Error("Forbidden: only an owner can start the launch offer");
    const { assertProEmailVerified } = await import("./pro-email-verification.server");
    await assertProEmailVerified(context.userId, context.claims);
    const orgId = (owner as any).lender_org_id as string;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { ensureCustomer, stripeRequest, priceIdColumn, currentStripeMode } = await import("./billing.server");
    const stripeMode = await currentStripeMode();

    const { data: org } = await supabaseAdmin
      .from("lender_orgs")
      .select("id, name, primary_contact_email, stripe_customer_id, stripe_test_customer_id")
      .eq("id", orgId)
      .maybeSingle();
    if (!org) throw new Error("Organization not found");

    const col = priceIdColumn(stripeMode);
    const { data: plans } = await supabaseAdmin
      .from("plan_tiers")
      .select("key, stripe_price_id, stripe_test_price_id")
      .in("key", ["mlo_growth_launch", "mlo_growth_v2"]);
    const pilotPrice = (plans ?? []).find((p: any) => p.key === "mlo_growth_launch")?.[col] ?? null;
    const growthPrice = (plans ?? []).find((p: any) => p.key === "mlo_growth_v2")?.[col] ?? null;
    if (!pilotPrice || !growthPrice) {
      throw new Error("Pilot pricing is not configured yet.");
    }

    // One subscription per organization, same rule as the monthly checkout.
    const { data: subState } = await supabaseAdmin
      .from("lender_orgs").select("subscription_status").eq("id", orgId).maybeSingle();
    if (["active", "trialing", "past_due"].includes((subState as any)?.subscription_status ?? "")) {
      throw new Error("ALREADY_SUBSCRIBED");
    }

    const renew = new Date(Date.now() + 90 * 86400_000).toLocaleDateString(data.language === "es" ? "es-US" : "en-US", { month: "long", day: "numeric", year: "numeric" });
    // One-time $397 payment: the checkout shows "$397 due today". The monthly
    // subscription is created after payment and first bills 90 days later.
    const session = await stripeRequest<{ id: string; url: string }>("/checkout/sessions", "POST", {
      mode: "payment",
      customer: await ensureCustomer(supabaseAdmin, org as any, stripeMode),
      client_reference_id: orgId,
      success_url: `${data.returnUrl}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${data.returnUrl}?checkout=cancelled`,
      line_items: [{ price: pilotPrice, quantity: 1 }],
      locale: data.language === "es" ? "es" : "auto",
      payment_intent_data: {
        setup_future_usage: "off_session",
        metadata: { sucasa_org_id: orgId, plan_key: "mlo_growth_launch" },
      },
      custom_text: {
        submit: {
          message: data.language === "es"
            ? `Hoy pagas $397 por los primeros 90 días de MLO Growth. Tu primer cargo mensual de $149 será alrededor del ${renew}, y luego $149 cada mes hasta que canceles. Puedes cancelar antes de esa fecha desde Facturación.`
            : `Due today: $397 for your first 90 days of MLO Growth. Your first $149 monthly charge is on about ${renew}, then $149 every month until you cancel. Cancel before that date from Billing.`,
        },
      },
      metadata: { sucasa_org_id: orgId, plan_key: "mlo_growth_launch" },
    }, stripeMode);

    const { logNetworkEvent } = await import("./network-events.server");
    await logNetworkEvent(supabaseAdmin, {
      action: "lender_pilot_checkout_started",
      actorUserId: context.userId,
      orgId,
      entityType: "lender_org",
      entityId: orgId,
    }).catch(() => undefined);

    return { url: session.url };
  });
