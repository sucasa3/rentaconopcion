/**
 * Christmas package purchases: one-time Checkout, granted only by the verified
 * payment webhook. Prices and entitlements are read from the package
 * definition on the server; the browser only names a package key.
 */
import { priceIdColumn, stripeRequest, type StripeMode } from "./billing.server";
import {
  PACKAGE_CONTACT_EMAIL, audiencePath, firstName, lastServiceDay,
  type PackageLanguage, type PackageOfficeType, type PublicPackage,
} from "./christmas-package";

type Admin = any;
const PRODUCT = "christmas_package";
const PACKAGE_COLUMNS = "key, name, price_cents, activation_allowance, waves, term_months, lender_staff_users, lender_review_records, stripe_price_id, stripe_test_price_id";

const toPublic = (p: any): PublicPackage => ({
  key: p.key, name: p.name, priceCents: p.price_cents, activations: p.activation_allowance, waves: p.waves,
  termMonths: p.term_months, lenderStaffUsers: p.lender_staff_users, lenderReviewRecords: p.lender_review_records,
});

export async function listPackages(admin: Admin): Promise<PublicPackage[]> {
  const { data, error } = await admin.from("invitation_packages").select(PACKAGE_COLUMNS).order("sort_order");
  if (error) throw new Error("Couldn't load the packages.");
  return ((data ?? []) as any[]).map(toPublic);
}

/** The Stripe price for a package in this mode, created from the package definition the first time it is needed. */
async function ensurePrice(admin: Admin, pkg: any, mode: StripeMode): Promise<string> {
  const column = priceIdColumn(mode);
  if (pkg[column]) return pkg[column] as string;
  const meta = { sucasa_product: PRODUCT, sucasa_package_key: pkg.key };
  const product = await stripeRequest<{ id: string }>("/products", "POST",
    { name: `SuCasa 2027 Homeowner Planning — ${pkg.name}`, metadata: meta }, mode, `sucasa-package-product-${pkg.key}`);
  const price = await stripeRequest<{ id: string }>("/prices", "POST",
    { product: product.id, unit_amount: pkg.price_cents, currency: "usd", metadata: meta }, mode, `sucasa-package-price-${pkg.key}-${pkg.price_cents}`);
  await admin.from("invitation_packages").update({ [column]: price.id }).eq("key", pkg.key);
  return price.id;
}

export type CheckoutInput = {
  packageKey: string; officeType: PackageOfficeType; buyerName: string; buyerEmail: string; officeName: string;
  language: PackageLanguage; origin: string; mode: StripeMode;
};

export async function createPackageCheckout(admin: Admin, input: CheckoutInput): Promise<{ url: string }> {
  const { data: pkg } = await admin.from("invitation_packages").select(PACKAGE_COLUMNS).eq("key", input.packageKey).maybeSingle();
  if (!pkg) throw new Error("That package is not available.");
  const { data: order, error } = await admin.from("invitation_package_orders").insert({
    package_key: pkg.key, office_type: input.officeType, buyer_name: input.buyerName, buyer_email: input.buyerEmail.toLowerCase(),
    office_name: input.officeName, language: input.language, livemode: input.mode === "live", price_cents: pkg.price_cents,
  }).select("id").single();
  if (error || !order) throw new Error("Couldn't start the purchase.");

  const meta = { sucasa_product: PRODUCT, sucasa_order_id: order.id, package_key: pkg.key, office_type: input.officeType };
  const back = `${input.origin}${audiencePath(input.officeType)}`;
  let session: any = null;
  // A stored price that no longer matches the package definition is replaced once.
  for (let attempt = 0; attempt < 2 && !session; attempt++) {
    const price = await ensurePrice(admin, pkg, input.mode);
    const created = await stripeRequest<any>("/checkout/sessions", "POST", {
      mode: "payment",
      line_items: [{ price, quantity: 1 }],
      customer_email: input.buyerEmail.toLowerCase(),
      client_reference_id: order.id,
      locale: input.language,
      // Always charged in US dollars, so "total paid" matches the package price everywhere.
      adaptive_pricing: { enabled: false },
      // Card payments confirm at once, through the checkout event the webhook already receives.
      payment_method_types: ["card"],
      metadata: meta,
      payment_intent_data: { metadata: meta, description: `SuCasa 2027 Homeowner Planning — ${pkg.name} (${input.officeName})` },
      success_url: `${input.origin}/christmas-gift/thank-you?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${back}?checkout=cancelled#packages`,
    }, input.mode, `sucasa-package-checkout-${order.id}-${attempt}`);
    if (created.amount_subtotal === pkg.price_cents) session = created;
    else {
      await stripeRequest(`/checkout/sessions/${created.id}/expire`, "POST", {}, input.mode).catch(() => undefined);
      await admin.from("invitation_packages").update({ [priceIdColumn(input.mode)]: null }).eq("key", pkg.key);
      pkg[priceIdColumn(input.mode)] = null;
    }
  }
  if (!session?.url) throw new Error("Couldn't open the payment page.");
  await admin.from("invitation_package_orders").update({ stripe_session_id: session.id }).eq("id", order.id);
  return { url: session.url as string };
}

/**
 * Checkout events for a package purchase. Returns false when the session is
 * not a package purchase. Safe to run any number of times for one session.
 */
export async function handlePackageCheckoutEvent(
  admin: Admin, eventType: string, session: any, mode: StripeMode, eventCreated?: number,
): Promise<boolean> {
  if (session?.metadata?.sucasa_product !== PRODUCT || !session.id) return false;
  const table = () => admin.from("invitation_package_orders");
  const live = mode === "live";
  if (eventType === "checkout.session.completed" || eventType === "checkout.session.async_payment_succeeded") {
    if (session.payment_status !== "paid") return true; // waits for the bank's answer
    const { data: order } = await table().select("id, livemode").eq("stripe_session_id", session.id).maybeSingle();
    if (!order) throw new Error("Package purchase not found for this payment.");
    if (order.livemode !== live) throw new Error("Package purchase mode mismatch.");
    const paidAt = new Date((eventCreated ?? session.created ?? Math.floor(Date.now() / 1000)) * 1000).toISOString();
    const { data: orderId, error } = await admin.rpc("finalize_invitation_package_order", {
      _session_id: session.id,
      _payment_intent: typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null),
      _amount_cents: typeof session.amount_total === "number" ? session.amount_total : null,
      _currency: session.currency ?? "usd",
      _paid_at: paidAt,
    });
    if (error || !orderId) throw new Error("Couldn't record the package purchase.");
    // The purchase is granted; an email problem is shown in Admin and retried there.
    await sendPackageOnboardingEmail(admin, orderId as string, { retry: false }).catch(() => undefined);
    return true;
  }
  if (eventType === "checkout.session.async_payment_failed" || eventType === "checkout.session.expired") {
    await table().update({ status: eventType.endsWith("expired") ? "expired" : "failed", updated_at: new Date().toISOString() })
      .eq("stripe_session_id", session.id).eq("livemode", live).eq("status", "pending");
    return true;
  }
  return true;
}

const STALE_SENDING_MS = 10 * 60 * 1000;

/**
 * Sends the onboarding email at most once: the row is claimed before sending,
 * and the provider receives the same key for every attempt on one purchase.
 */
export async function sendPackageOnboardingEmail(admin: Admin, orderId: string, opts: { retry: boolean }): Promise<"sent" | "suppressed" | "failed" | "skipped"> {
  const table = () => admin.from("invitation_package_orders");
  let claimable = ["pending"];
  if (opts.retry) {
    const { data: cur } = await table().select("onboarding_email_status, onboarding_email_attempted_at").eq("id", orderId).maybeSingle();
    const stale = cur?.onboarding_email_status === "sending"
      && Date.now() - Date.parse(cur.onboarding_email_attempted_at ?? "") > STALE_SENDING_MS;
    claimable = stale ? ["pending", "failed", "sending"] : ["pending", "failed"];
  }
  const { data: claimed } = await table()
    .update({ onboarding_email_status: "sending", onboarding_email_attempted_at: new Date().toISOString(), onboarding_email_error: null })
    .eq("id", orderId).eq("status", "paid").in("onboarding_email_status", claimable)
    .select("id, buyer_name, buyer_email, office_name, language, amount_paid_cents, price_cents, term_starts_on, term_ends_on, invitation_packages(name, activation_allowance, waves)");
  const o = (claimed ?? [])[0] as any;
  if (!o) return "skipped";
  let status: "sent" | "suppressed" | "failed" = "failed";
  let problem: string | null = null;
  try {
    const { sendTemplateEmail } = await import("./email-templates/send-email");
    const result = await sendTemplateEmail("package-onboarding", o.buyer_email, {
      purpose: "transactional",
      replyTo: PACKAGE_CONTACT_EMAIL,
      idempotencyKey: `package-onboarding-${o.id}`,
      templateData: {
        firstName: firstName(o.buyer_name), officeName: o.office_name, packageName: o.invitation_packages?.name ?? "",
        activations: o.invitation_packages?.activation_allowance ?? 0, waves: o.invitation_packages?.waves ?? 1,
        startsOn: o.term_starts_on, serviceThrough: o.term_ends_on ? lastServiceDay(o.term_ends_on) : null,
        amountPaidCents: o.amount_paid_cents ?? o.price_cents, lang: o.language,
      },
    });
    status = result.sent ? "sent" : "suppressed";
    if (!result.sent) problem = "The address has opted out of SuCasa email or cannot receive it.";
  } catch (e) {
    problem = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    console.error("[package-onboarding] send failed", o.id, problem);
  }
  await table().update({
    onboarding_email_status: status, onboarding_email_error: problem,
    ...(status === "sent" ? { onboarding_email_sent_at: new Date().toISOString() } : {}),
  }).eq("id", o.id);
  return status;
}

export type PackageConfirmation =
  | { status: "not_found" }
  | { status: "pending" | "failed" | "expired"; backTo: "/lenders/offer" | "/christmas-gift" }
  | {
      status: "paid"; backTo: "/lenders/offer" | "/christmas-gift"; test: boolean;
      packageName: string; amountPaidCents: number; activations: number; waves: number;
      startsOn: string; serviceThrough: string; officeName: string;
    };

/** Read-only: what the buyer's return page may show. Payment is never confirmed from here. */
export async function getPackageConfirmation(admin: Admin, sessionId: string): Promise<PackageConfirmation> {
  const { data: o } = await admin.from("invitation_package_orders")
    .select("status, office_type, office_name, livemode, amount_paid_cents, price_cents, term_starts_on, term_ends_on, invitation_packages(name, activation_allowance, waves)")
    .eq("stripe_session_id", sessionId).maybeSingle();
  if (!o) return { status: "not_found" };
  const backTo = audiencePath(o.office_type as PackageOfficeType);
  if (o.status !== "paid" || !o.term_starts_on || !o.term_ends_on) {
    return { status: o.status === "paid" ? "pending" : (o.status as "pending" | "failed" | "expired"), backTo };
  }
  return {
    status: "paid", backTo, test: !o.livemode,
    packageName: o.invitation_packages?.name ?? "", amountPaidCents: o.amount_paid_cents ?? o.price_cents,
    activations: o.invitation_packages?.activation_allowance ?? 0, waves: o.invitation_packages?.waves ?? 1,
    startsOn: o.term_starts_on, serviceThrough: lastServiceDay(o.term_ends_on), officeName: o.office_name,
  };
}

/** Admin: every paid or failed purchase, the offices a purchase can be moved to, and campaigns still on the launch-date term. */
export async function listPackageOrders(admin: Admin) {
  const [{ data: orders }, { data: firms }, { data: legacy }] = await Promise.all([
    admin.from("invitation_package_orders")
      .select("id, status, livemode, buyer_name, buyer_email, office_name, office_type, language, amount_paid_cents, price_cents, paid_at, created_at, term_starts_on, term_ends_on, firm_id, campaign_id, onboarding_email_status, onboarding_email_error, onboarding_email_sent_at, invitation_packages(name), invitation_firms(name), invitation_campaigns(name)")
      .neq("status", "pending").order("created_at", { ascending: false }).limit(200),
    admin.from("invitation_firms").select("id, name, office_type").not("office_type", "is", null).order("name").limit(500),
    admin.from("invitation_campaigns").select("id, name, launch_date, expires_on")
      .not("package_key", "is", null).is("term_starts_on", null).not("launch_date", "is", null),
  ]);
  const rows = (orders ?? []) as any[];
  // A buyer whose email already belongs to a lender workspace: shown to Admin as a suggestion, never linked automatically.
  const emails = [...new Set(rows.map((o) => o.buyer_email as string))];
  const { data: people } = emails.length ? await admin.from("profiles").select("id, email").in("email", emails) : { data: [] };
  const ids = ((people ?? []) as any[]).map((x) => x.id as string);
  const { data: memberships } = ids.length ? await admin.from("lender_members").select("user_id, lender_orgs(name, org_type)").in("user_id", ids) : { data: [] };
  const orgsFor = (email: string) => {
    const person = ((people ?? []) as any[]).filter((x) => (x.email ?? "").toLowerCase() === email).map((x) => x.id);
    return [...new Set(((memberships ?? []) as any[]).filter((m) => person.includes(m.user_id) && m.lender_orgs?.org_type === "lender").map((m) => (m.lender_orgs?.name ?? "Unnamed") as string))];
  };
  return {
    orders: rows.map((o) => ({
      id: o.id as string, status: o.status as "paid" | "failed" | "expired", test: !o.livemode,
      buyerName: o.buyer_name as string, buyerEmail: o.buyer_email as string, officeName: o.office_name as string,
      officeType: o.office_type as PackageOfficeType, language: o.language as PackageLanguage,
      packageName: (o.invitation_packages?.name ?? "") as string, amountCents: (o.amount_paid_cents ?? o.price_cents) as number,
      paidAt: (o.paid_at ?? null) as string | null, createdAt: o.created_at as string,
      startsOn: (o.term_starts_on ?? null) as string | null,
      serviceThrough: o.term_ends_on ? lastServiceDay(o.term_ends_on) : null,
      firmId: (o.firm_id ?? null) as string | null, firmName: (o.invitation_firms?.name ?? null) as string | null,
      campaignName: (o.invitation_campaigns?.name ?? null) as string | null,
      emailStatus: o.onboarding_email_status as "pending" | "sending" | "sent" | "failed" | "suppressed",
      emailError: (o.onboarding_email_error ?? null) as string | null, emailSentAt: (o.onboarding_email_sent_at ?? null) as string | null,
      existingLenderOrgs: orgsFor(o.buyer_email as string),
    })),
    offices: ((firms ?? []) as any[]).map((f) => ({ id: f.id as string, name: f.name as string, officeType: f.office_type as PackageOfficeType })),
    launchDateTerms: ((legacy ?? []) as any[]).map((c) => ({ id: c.id as string, name: c.name as string, launchDate: c.launch_date as string, expiresOn: (c.expires_on ?? null) as string | null })),
  };
}
