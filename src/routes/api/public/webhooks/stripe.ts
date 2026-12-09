/**
 * Stripe webhook: keeps subscription state in sync when payments succeed,
 * fail, or a subscription is cancelled. Signature is verified before any
 * write; without a configured signing secret the endpoint refuses traffic.
 */
import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";

function verify(payload: string, header: string | null, secret: string): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((p) => p.split("=") as [string, string]),
  );
  const t = parts["t"];
  const v1 = parts["v1"];
  if (!t || !v1) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  const a = Buffer.from(v1);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export const Route = createFileRoute("/api/public/webhooks/stripe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const liveSecret = process.env["STRIPE_WEBHOOK_SECRET"];
        const testSecret = process.env["STRIPE_TEST_WEBHOOK_SECRET"];
        if (!liveSecret && !testSecret)
          return new Response("Webhook secret not configured", { status: 503 });

        const body = await request.text();
        const sig = request.headers.get("stripe-signature");
        // Each mode is verified only with its own signing secret, and the
        // event's own livemode flag must agree with the secret that signed it.
        const liveOk = Boolean(liveSecret && verify(body, sig, liveSecret));
        const testOk = !liveOk && Boolean(testSecret && verify(body, sig, testSecret));
        if (!liveOk && !testOk) {
          return new Response("Invalid signature", { status: 401 });
        }

        const event = JSON.parse(body) as { id?: string; type: string; created?: number; livemode?: boolean; data: { object: any } };
        if (liveOk !== Boolean(event.livemode)) {
          return new Response("Mode mismatch", { status: 401 });
        }
        const mode = liveOk ? ("live" as const) : ("test" as const);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { applySubscription, stripeRequest } = await import("@/lib/billing.server");

        // Each provider event is processed at most once; retries and replays
        // of an already-recorded event id are acknowledged without effect.
        if (event.id) {
          const { error: dupErr } = await (supabaseAdmin as any).from("stripe_webhook_events").insert({
            event_id: event.id,
            event_type: event.type,
            livemode: Boolean(event.livemode),
            object_id: event.data?.object?.id ?? null,
            event_created: event.created ? new Date(event.created * 1000).toISOString() : null,
          });
          if (dupErr) {
            if ((dupErr as any).code === "23505") return new Response("duplicate");
            return new Response("Could not record event", { status: 500 });
          }
        }

        /**
         * A homeowner's own Premium membership is a separate product from a
         * lender subscription: it belongs to the homeowner and never touches
         * an organization's plan.
         */
        const homeownerId = (sub: any): string | null =>
          sub?.metadata?.sucasa_product === "premium_membership"
            ? (sub.metadata.sucasa_homeowner_id ?? null)
            : null;

        async function route(sub: any) {
          const owner = homeownerId(sub);
          if (!owner) {
            await applySubscription(supabaseAdmin, sub);
            return;
          }
          const premium = await import("@/lib/premium.server");
          const live = ["active", "trialing", "past_due"].includes(sub.status);
          if (live) {
            await premium.startMembership({
              homeownerId: owner,
              fundingSource: "homeowner_paid",
              stripeSubscriptionId: sub.id,
              stripeCustomerId: sub.customer ?? null,
              priceCents: sub.items?.data?.[0]?.price?.unit_amount ?? null,
            });
          } else {
            await premium.endMembership(owner);
          }
        }

        // Christmas package purchases: granted only here, after the signature
        // check. A failure releases the event id so the provider's retry is
        // processed instead of being acknowledged as a duplicate.
        if (event.type.startsWith("checkout.session.")) {
          try {
            const { handlePackageCheckoutEvent } = await import("@/lib/christmas-package.server");
            if (await handlePackageCheckoutEvent(supabaseAdmin, event.type, event.data.object, mode, event.created)) {
              return new Response("ok");
            }
          } catch (e) {
            console.error("[stripe webhook] package purchase failed", e);
            if (event.id) await (supabaseAdmin as any).from("stripe_webhook_events").delete().eq("event_id", event.id);
            return new Response("Could not record purchase", { status: 500 });
          }
        }

        switch (event.type) {
          case "checkout.session.completed": {
            const subId = event.data.object?.subscription;
            if (!subId && event.data.object?.mode === "payment") {
              const { finalizeLaunchPayment } = await import("@/lib/billing.server");
              await finalizeLaunchPayment(supabaseAdmin, event.data.object, mode);
              break;
            }
            if (subId) await route(await stripeRequest(`/subscriptions/${subId}`, "GET", undefined, mode));
            break;
          }
          case "customer.subscription.created":
          case "customer.subscription.updated":
          case "customer.subscription.deleted":
          case "invoice.payment_failed":
          case "invoice.payment_succeeded": {
            const obj = event.data.object;
            const sub = obj?.object === "subscription" ? obj : obj?.subscription
              ? await stripeRequest(`/subscriptions/${obj.subscription}`, "GET", undefined, mode)
              : null;
            if (sub) await route(sub);
            break;
          }
          default:
            break;
        }

        return new Response("ok");
      },
    },
  },
});
