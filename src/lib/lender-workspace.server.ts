/**
 * Lender workspace reads — server only.
 *
 * Everything a lender sees by name passes through `classifyLenderAccess` here,
 * so no route, component or legacy caller can widen access on its own. The gate
 * runs once, produces an access map, and every downstream list is filtered by
 * that map before it leaves the server.
 */
import { selectInChunks } from "./chunked-in";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { lenderLegacyAllowed, lenderSafeReasons } from "@/lib/lender-privacy";
import {
  classifyLenderAccess,
  channelDecision,
  allowedChannels,
  hasScope,
  checkClaimSupport,
  REVIEW_TYPES,
  supportsReview,
  type ChannelPermissionRecord,
  type LenderAccess,
  type PermittedRankingInput,
  type ReviewType,
} from "@/lib/lender-access";
import { deriveLenderFacts } from "@/lib/lender-facts";
import type { RosterFacts } from "@/lib/lender-roster-facts";
import { centsFromCents, formatMoney, type Cents } from "@/lib/money";
import {
  compareDaily,
  nextStepFor,
  objectiveFor,
  openerFor,
  SUPPRESSED_STAGES,
  urgencyFor,
  rankScore as dailyRankScore,
  type OutcomeStage,
  type Temperature,
} from "@/lib/lender-daily";

const admin = () => supabaseAdmin as any;
const DAY = 864e5;

/** Legacy opportunity categories → lender review vocabulary. */
const CATEGORY_TO_REVIEW: Record<string, ReviewType> = {
  equity: "equity_review",
  heloc: "home_equity_conversation",
  refinance_review: "refinance_review",
  mortgage_review: "mortgage_checkup",
  mortgage_age: "mortgage_checkup",
  move_up: "move_planning",
  market_timing: "move_planning",
  home_condition: "improvement_planning",
  permit_activity: "property_change",
  free_and_clear: "home_equity_conversation",
  recent_purchase: "recent_purchase",
  investment: "move_planning",
  distress: "property_change",
};

export interface LenderClientRow {
  id: string;
  portfolioId: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  homeownerId: string | null;
  access: LenderAccess;
  permissions: ChannelPermissionRecord | null;
  channels: { call: boolean; text: boolean; email: boolean };
  channelReasons: Record<string, string>;
  /** Canonical cents. Normalized at the source adapter — never re-scaled downstream. */
  estimatedValueCents: Cents | null;
  /** Where the value came from: a cached property record, or a loan-derived estimate. */
  valueSource: "property_record" | "loan_estimate";
  /** Plain-language reason when the numbers can't be shown for this record. */
  dataGap: string | null;

  estimatedBalanceCents: Cents | null;
  estimatedEquityCents: Cents | null;
  estimatedLtvPct: number | null;
  /** Confidence of the modeled value; null for a loan-derived estimate. */
  valueConfidence: "high" | "medium" | "low" | null;
  /** Set when equity and LTV are withheld by the canonical confidence rules. */
  equityWithheldReason: string | null;
  /** Recorded purchase date behind tenureYears; null when ownership is unknown. */
  purchaseDateOnRecord: string | null;
  /** Mortgage age only — never time in the home. */
  loanAgeYears: number | null;
  /** Recorded note rate, percent — mortgage scope only. */
  recordedRatePct: number | null;
  /** Equity shown as full value because no active loan was found (display only). */
  equityInferredNoLien: boolean;
  /** Years owned, from a recorded purchase only. */
  tenureYears: number | null;
  lastContactAt: string | null;
  engagedRecently: boolean;
  engagementLine: string | null;
  askedToConnect: boolean;
  inquirySnapshot: { estimatedValue: number | null; estimatedEquity: number | null; capturedAt: string | null } | null;
  annualReviewDue: boolean;
  reviews: ReviewCard[];
  priority: number;
  band: Temperature;

  // --- Daily workflow -------------------------------------------------------
  /** Urgency label. Explains the recommendation; never reorders the list. */
  temperature: Temperature;
  urgencyReason: string;
  /** Where the existing priority engine places them, after contactability. */
  rank: number;
  contactable: boolean;
  /** One line: why this person, why today. */
  whyToday: string;
  /** What this outreach is for. */
  objective: string;
  /** What SuCasa recommends doing. */
  recommendedAction: string;
  /** What to say first. */
  opener: string;
  /** Administrative step SuCasa scheduled after the last recorded outcome. */
  openNextStep: { label: string; dueAt: string | null; overdueDays: number | null } | null;
  lastOutcome: { stage: string; occurredAt: string } | null;
  /** Latest post-call conversation — display context only, never ranked on. */
  lastConversation: {
    summary: string;
    opener: string | null;
    reason: string | null;
    timeframeText: string | null;
  } | null;
  cadence: "active" | "in_process" | "post_close" | "paused";
}

export interface ReviewCard {
  id: string;
  type: ReviewType;
  label: string;
  blurb: string;
  action: string;
  reasonCodes: string[];
  sourceFields: PermittedRankingInput[];
  why: string[];
  priority: number;
}

/** Resolve the lender org(s) and books this user may work in. */
export async function lenderScope(supabase: any, userId: string, orgId?: string | null) {
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  let orgIds: string[] = [];
  let isManager = Boolean(isAdmin);

  const { data: members } = await supabase
    .from("lender_members")
    .select("lender_org_id, role, lender_orgs(id, org_type, name)")
    .eq("user_id", userId);
  const mine = (members ?? []).filter((m: any) => m.lender_orgs?.org_type === "lender");
  if (mine.length) {
    orgIds = mine.map((m: any) => m.lender_org_id);
    isManager = isManager || mine.some((m: any) => ["owner", "admin", "manager"].includes(m.role));
  } else if (isAdmin) {
    const { data } = await supabase.from("lender_orgs").select("id").eq("org_type", "lender").limit(1);
    orgIds = (data ?? []).map((o: any) => o.id);
  }
  if (orgId) orgIds = orgIds.filter((o) => o === orgId);
  if (!orgIds.length) return null;

  const { data: books } = await admin()
    .from("lender_portfolios")
    .select("id, name, lender_org_id, assigned_user_id")
    .in("lender_org_id", orgIds);
  // Officers see books assigned to them. Unassigned books are shared only in
  // single-officer orgs; on Branch plans they stay with the manager.
  const teamOrgs = new Set<string>();
  for (const oid of orgIds) {
    const { data: t } = await supabase.rpc("lender_team_enabled", { _org_id: oid });
    if (t) teamOrgs.add(oid);
  }
  const visible = (books ?? []).filter(
    (b: any) =>
      isManager ||
      b.assigned_user_id === userId ||
      (!b.assigned_user_id && !teamOrgs.has(b.lender_org_id)),
  );
  visible.sort((a: any, b: any) => Number(b.assigned_user_id === userId) - Number(a.assigned_user_id === userId) || a.id.localeCompare(b.id));
  const { data: org } = await admin()
    .from("lender_orgs")
    .select("id, name")
    .eq("id", orgIds[0])
    .maybeSingle();

  return {
    orgIds,
    orgId: orgIds[0] as string,
    orgName: org?.name ?? "Your team",
    books: visible.map((b: any) => ({ id: b.id, name: b.name })),
    bookIds: visible.map((b: any) => b.id) as string[],
    isManager,
  };
}

/**
 * The single gated read. Returns every homeowner the lender may see by name,
 * plus aggregate-only counts for those it may not.
 */
export async function readLenderWorkspace(
  supabase: any,
  userId: string,
  opts: { orgId?: string | null } = {},
) {
  return readWorkspace(supabase, userId, { orgId: opts.orgId ?? null });
}

/**
 * Gated money facts for a roster or client search: the same scope, access
 * classification and `deriveLenderFacts` derivation the profile uses, without
 * the outreach, opportunity and outcome reads a list of figures does not need.
 * `bookIds` are the books in the caller's scope; a client missing from `facts`
 * is one the caller may not see figures for.
 */
export async function readLenderBookFacts(
  supabase: any,
  userId: string,
  bookId?: string | null,
): Promise<{ bookIds: string[]; facts: Map<string, RosterFacts> } | null> {
  const ws = await readWorkspace(supabase, userId, { bookId: bookId ?? null, factsOnly: true });
  if (!ws) return null;
  const facts = new Map<string, RosterFacts>();
  for (const r of ws.book as LenderClientRow[]) {
    facts.set(r.id, {
      valueCents: r.estimatedValueCents,
      balanceCents: r.estimatedBalanceCents,
      equityCents: r.estimatedEquityCents,
      ltvPct: r.estimatedLtvPct,
      ratePct: r.recordedRatePct,
      loanAgeYears: r.loanAgeYears,
      equityInferredNoLien: r.equityInferredNoLien,
    });
  }
  return { bookIds: ws.books.map((b: { id: string }) => b.id), facts };
}

/**
 * `factsOnly` skips the reads that only feed reviews, ranking and contact
 * history; it is private so no caller can receive a workspace built without them.
 */
async function readWorkspace(
  supabase: any,
  userId: string,
  opts: { orgId?: string | null; bookId?: string | null; factsOnly?: boolean },
) {
  const scope = await lenderScope(supabase, userId, opts.orgId ?? null);
  if (!scope) return null;
  const bookIds = opts.bookId ? scope.bookIds.filter((b) => b === opts.bookId) : scope.bookIds;
  const none = { data: [] as any[] };

  const [{ data: clients }, { data: consents }, { data: sponsorships }, { data: agentLinks }] =
    await Promise.all([
      bookIds.length
        ? admin()
            .from("lender_portfolio_clients")
            .select(
              "id, portfolio_id, client_name, client_email, client_phone, address_line1, city, state, zip, homeowner_id, archived_at, archived_reason, relationship_basis, contact_marketing_permission, intelligence_access_scope, loan_amount_at_close_cents, rate_at_close, notes, term_months, close_date, created_at",
            )
            .in("portfolio_id", bookIds)
        : Promise.resolve({ data: [] }),
      admin()
        .from("consent_records")
        .select("id, homeowner_id, consent_type, scope, status, granted_at, context")
        .eq("recipient_org_id", scope.orgId)
        .eq("status", "granted")
        .limit(1000),
      admin()
        .from("premium_sponsorships")
        .select("id, homeowner_id, portfolio_client_id, status")
        .eq("lender_org_id", scope.orgId)
        .limit(1000),
      admin()
        .from("agent_lender_connections")
        .select("id, agent_org_id, status")
        .eq("lender_org_id", scope.orgId)
        .limit(500),
    ]);

  const { data: inboundRequests, error: inboundError } = (clients ?? []).length
    ? await selectInChunks<any>((clients ?? []).map((c: any) => c.id), (b) => admin().from("homeowner_lending_requests").select("*").in("lender_client_id", b))
        .then((d) => ({ data: d.sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))), error: null as any }))
        .catch((e) => ({ data: [] as any[], error: e }))
    : { data: [], error: null };
  if (inboundError) throw new Error(inboundError.message);
  const grantedConsentIds = new Set((consents ?? []).map((c: any) => c.id));
  const inboundByClient = new Map<string, any>();
  for (const r of inboundRequests ?? []) {
    if (r.status === "open" && grantedConsentIds.has(r.consent_record_id) && r.lender_client_id && !inboundByClient.has(r.lender_client_id)) inboundByClient.set(r.lender_client_id, r);
  }
  const rows = ((clients ?? []) as any[]).filter((c) => !c.archived_at || (c.archived_reason === "inbound_capacity_pending" && inboundByClient.has(c.id)));
  const archivedCount = ((clients ?? []) as any[]).length - rows.length;
  const clientIds = rows.map((c) => c.id);

  // Consent, sponsorship and agent-relationship lookups.
  const requestByHomeowner = new Map<string, any>();
  const intelByHomeowner = new Map<string, any>();
  for (const c of (consents ?? []) as any[]) {
    if (c.consent_type === "connection_request" && !requestByHomeowner.has(c.homeowner_id))
      requestByHomeowner.set(c.homeowner_id, c);
    if (c.consent_type === "intelligence_access" && !intelByHomeowner.has(c.homeowner_id))
      intelByHomeowner.set(c.homeowner_id, c);
  }
  const sponsoredClientIds = new Set(
    ((sponsorships ?? []) as any[]).filter((s) => s.status === "active").map((s) => s.portfolio_client_id),
  );
  const sponsoredHomeownerIds = new Set(
    ((sponsorships ?? []) as any[]).filter((s) => s.status === "active").map((s) => s.homeowner_id),
  );
  const agentConnected = ((agentLinks ?? []) as any[]).some((a) => a.status === "active");

  // Batched per 100 ids: a single GET with hundreds of ids returns HTTP 400.
  const inChunks = (run: (b: string[]) => any, sortKey?: string) =>
    selectInChunks<any>(clientIds, run).then((d) => ({
      data: sortKey ? d.sort((x, y) => (sortKey === "score" ? (y.score ?? 0) - (x.score ?? 0) : String(y[sortKey]).localeCompare(String(x[sortKey])))) : d,
    }));
  const [{ data: perms }, { data: opps }, { data: events }, { data: messages }, { data: outcomes }, { data: delivery }] =
    opts.factsOnly ? [none, none, none, none, none, none] : await Promise.all([
      inChunks((b) => admin().from("outreach_channel_permissions").select("*").in("portfolio_client_id", b)),
      inChunks(
        (b) =>
          admin()
            .from("homeowner_opportunities")
            .select("id, portfolio_client_id, category, strength, score, reasons, reason_codes, source_fields, state")
            .in("portfolio_client_id", b)
            .eq("state", "open")
            .limit(1000),
        "score",
      ),
      inChunks((b) =>
        admin()
          .from("outreach_events")
          .select("portfolio_client_id, event, occurred_at")
          .in("portfolio_client_id", b)
          .gte("occurred_at", new Date(Date.now() - 30 * DAY).toISOString()),
      ),
      inChunks(
        (b) => admin().from("outreach_messages").select("portfolio_client_id, sent_at, created_at").in("portfolio_client_id", b).limit(1000),
        "created_at",
      ),
      inChunks(
        (b) =>
          admin()
            .from("opportunity_outcomes")
            .select("portfolio_client_id, stage, occurred_at, next_step, next_step_due_at")
            .in("portfolio_client_id", b)
            .limit(1000),
        "occurred_at",
      ),
      admin()
        .from("service_delivery_events")
        .select("event_type, quantity")
        .eq("org_id", scope.orgId)
        .gte("occurred_at", new Date(Date.now() - 30 * DAY).toISOString())
        .limit(3000),
    ]);

  const permByClient = new Map(((perms ?? []) as any[]).map((p) => [p.portfolio_client_id, p]));

  // Person-level communication preferences override the organization layer
  // whenever they are stricter, so a homeowner's opt-out blocks SuCasa-powered
  // outreach through any organization holding their business record.
  if (!opts.factsOnly) {
    const { personChannelBlocks } = await import("@/lib/messaging-policy.server");
    const blocks = await personChannelBlocks(
      admin(),
      rows.map((c: any) => ({ id: c.id, email: c.client_email, phone: c.client_phone })),
    );
    for (const [clientId, block] of blocks) {
      const existing = permByClient.get(clientId);
      if (existing) {
        existing.do_not_email = existing.do_not_email || block.do_not_email;
        existing.do_not_text = existing.do_not_text || block.do_not_text;
        existing.do_not_call = existing.do_not_call || block.do_not_call;
      } else {
        permByClient.set(clientId, { portfolio_client_id: clientId, ...block });
      }
    }
  }
  const oppsByClient = new Map<string, any[]>();
  for (const o of (opps ?? []) as any[]) {
    const list = oppsByClient.get(o.portfolio_client_id) ?? [];
    list.push(o);
    oppsByClient.set(o.portfolio_client_id, list);
  }
  const engagement = new Map<string, string>();
  for (const e of (events ?? []) as any[]) {
    if (!["open", "click", "reply"].includes(e.event)) continue;
    if (Date.now() - new Date(e.occurred_at).getTime() > 14 * DAY) continue;
    if (!engagement.has(e.portfolio_client_id)) {
      engagement.set(
        e.portfolio_client_id,
        e.event === "reply"
          ? "Replied to your last message"
          : e.event === "click"
            ? "Opened and clicked their last update"
            : "Opened their monthly Home Intelligence report",
      );
    }
  }
  const lastContact = new Map<string, string>();
  for (const m of (messages ?? []) as any[]) {
    const at = m.sent_at ?? m.created_at;
    if (at && !lastContact.has(m.portfolio_client_id)) lastContact.set(m.portfolio_client_id, at);
  }
  const workedClients = new Set(((outcomes ?? []) as any[]).map((o) => o.portfolio_client_id));
  const closedOrDeclined = new Set(
    ((outcomes ?? []) as any[])
      .filter((o) => o.stage === "closed" || o.stage === "not_interested")
      .map((o) => o.portfolio_client_id),
  );
  // Latest recorded outcome per homeowner drives cadence, prospecting
  // suppression and the open administrative follow-up.
  const lastOutcomeByClient = new Map<string, any>();
  for (const o of (outcomes ?? []) as any[]) {
    if (!lastOutcomeByClient.has(o.portfolio_client_id))
      lastOutcomeByClient.set(o.portfolio_client_id, o);
  }

  // Latest post-call conversation per homeowner — context for the card, not
  // an input to ranking.
  // Scoped by org (not a 1000-id IN filter, which overflows the request URL).
  const { data: convoRows } = clientIds.length && !opts.factsOnly
    ? await admin()
        .from("professional_conversations")
        .select(
          "portfolio_client_id, summary, suggested_opener, follow_up_reason, follow_up_timeframe_text",
        )
        .eq("org_id", scope.orgId)
        .order("created_at", { ascending: false })
        .limit(1000)
    : { data: [] as any[] };


  const lastConvoByClient = new Map<string, any>();
  for (const cv of (convoRows ?? []) as any[]) {
    if (!lastConvoByClient.has(cv.portfolio_client_id))
      lastConvoByClient.set(cv.portfolio_client_id, cv);
  }

  // --- Cached property records ----------------------------------------------
  // The same cache the agent side reads. No provider call is made here, so this
  // costs nothing extra; it just lets the lender see real value/mortgage facts
  // instead of a loan-derived estimate.
  // Canonical facts — the same snapshot the agent side and every draft use.
  const { clientFactsFor } = await import("@/lib/client-facts.server");
  const factsByClient = await clientFactsFor(admin(), rows as any[]);

  // --- Per-homeowner classification + facts ---------------------------------
  const now = new Date();
  const visible: LenderClientRow[] = [];
  const aggregate = { sponsoredOnly: 0, agentConnectedOnly: 0, noBasis: 0 };

  for (const c of rows) {
    const inbound = inboundByClient.get(c.id);
    const activeInbound = inbound?.status === "open" && grantedConsentIds.has(inbound.consent_record_id) ? inbound : null;
    const consentRequest = c.homeowner_id ? requestByHomeowner.get(c.homeowner_id) : null;
    const request = activeInbound ? { scope: activeInbound.shared_fields } :
      consentRequest?.context?.via === "money_lending_contact" ? null : consentRequest;
    const intel = c.homeowner_id ? intelByHomeowner.get(c.homeowner_id) : null;
    const access = classifyLenderAccess({
      relationshipBasis: c.relationship_basis,
      intelligenceAccessScope: c.intelligence_access_scope,
      hasConnectionRequest: Boolean(request),
      connectionRequestScope: request?.scope ?? null,
      hasIntelligenceConsent: Boolean(intel),
      intelligenceConsentScope: intel?.scope ?? null,
      isSponsored:
        sponsoredClientIds.has(c.id) ||
        (c.homeowner_id ? sponsoredHomeownerIds.has(c.homeowner_id) : false),
      isAgentConnected: agentConnected,
    });

    if (!access.named) {
      if (access.category === "sponsored_only") aggregate.sponsoredOnly++;
      else if (access.category === "agent_connected_only") aggregate.agentConnectedOnly++;
      else aggregate.noBasis++;
      continue;
    }

    // Value, balance, equity, LTV, mortgage age and ownership tenure — one
    // pure derivation that follows the canonical confidence rules (withheld
    // equity is never rebuilt) and keeps mortgage age apart from ownership.
    const canonical = factsByClient.get(c.id) ?? null;
    const money = deriveLenderFacts(c, canonical, access, now);
    const { value, balance, equity, ltv, loanAgeYears, tenureYears, valueSource } = money;
    const dataGap =
      value == null
        ? c.address_line1
          ? "No property record on file for this address yet."
          : "No address on this record yet."
        : null;


    const perm = (permByClient.get(c.id) ?? null) as ChannelPermissionRecord | null;
    const engagementLine = hasScope(access, "engagement") ? (engagement.get(c.id) ?? null) : null;
    const lastAt = lastContact.get(c.id) ?? null;

    const facts: Partial<Record<PermittedRankingInput, unknown>> = {
      estimated_value: value,
      estimated_mortgage_balance: balance,
      estimated_equity: equity,
      estimated_ltv: ltv,
      loan_age: loanAgeYears,
      tenure_years: tenureYears,
      homeowner_engagement: engagementLine,
      days_since_contact: lastAt ? Math.floor((Date.now() - new Date(lastAt).getTime()) / DAY) : null,
    };

    const reviews = buildReviews({
      clientId: c.id,
      legacy: oppsByClient.get(c.id) ?? [],
      facts,
      value,
      // Inferred full-value equity (no active loan found) never ranks Today.
      equity: canonical?.equityInferredNoLien ? null : equity,
      ltv: canonical?.equityInferredNoLien ? null : ltv,
      // No earlier value/equity figure is saved, so change claims have no support yet.
      historicalComparison: false,
      loanAgeYears,
      recordedRatePct: hasScope(access, "mortgage") ? (canonical?.ratePct ?? null) : null,
      rateFromRecord: !!canonical?.rateFromRecord,
      noActiveLien: !!canonical?.equityInferredNoLien,
      rawEquity: equity,
      tenureYears,
      engagementLine,
      askedToConnect: access.category === "asked_to_connect",
      worked: workedClients.has(c.id),
      daysSinceContact: facts.days_since_contact as number | null,
    });

    if (activeInbound) {
      const meta = REVIEW_TYPES.mortgage_checkup;
      reviews.unshift({ id: `${c.id}:inbound`, type: "mortgage_checkup", label: meta.label,
        blurb: meta.blurb, action: "Respond to their financing request", reasonCodes: ["homeowner_requested"],
        sourceFields: [], why: [activeInbound.capacity_pending && c.archived_at ? "Homeowner requested financing; profile activation is waiting for available capacity." : "Homeowner requested a financing conversation"], priority: 95 });
    }
    const priority = activeInbound ? 95 : reviews[0]?.priority ?? (access.category === "asked_to_connect" ? 95 : 20);
    const contactDetail = {
      hasPhone: Boolean((activeInbound ? activeInbound.contact_phone : c.client_phone ?? "")?.trim()),
      hasEmail: Boolean((activeInbound ? activeInbound.contact_email : c.client_email ?? "")?.trim()),
    };
    const channels = allowedChannels(perm, access, contactDetail);
    const channelReasons: Record<string, string> = {};
    for (const ch of ["call", "text", "email"] as const) {
      channelReasons[ch] = channelDecision(ch, perm, access, contactDetail).reason;
    }


    // --- Daily workflow ------------------------------------------------------
    const askedToConnect = access.category === "asked_to_connect";
    const contactable = channels.length > 0;
    const annualReviewDue = lastAt
      ? Date.now() - new Date(lastAt).getTime() > 365 * DAY
      : Boolean(c.close_date);

    const last = lastOutcomeByClient.get(c.id) ?? null;
    const lastStage = (last?.stage ?? null) as OutcomeStage | null;
    const plan = lastStage ? nextStepFor(lastStage) : null;
    const dueAt: string | null = last?.next_step_due_at ?? null;
    const overdueDays =
      dueAt && Date.now() > new Date(dueAt).getTime()
        ? Math.floor((Date.now() - new Date(dueAt).getTime()) / DAY)
        : null;
    const openNextStep =
      last && (last.next_step || plan)
        ? { label: last.next_step ?? plan!.nextStep, dueAt, overdueDays }
        : null;

    const { temperature, urgencyReason } = urgencyFor({
      askedToConnect,
      priority,
      daysSinceContact: facts.days_since_contact as number | null,
      followUpOverdueDays: overdueDays,
      annualReviewDue,
      engagedRecently: Boolean(engagementLine),
      hasReview: reviews.length > 0,
    });

    const topReview = reviews[0] ?? null;
    const whyToday = askedToConnect
      ? (activeInbound?.capacity_pending && c.archived_at ? "Financing inquiry received — profile activation waiting for capacity." : "They asked to connect through SuCasa.")
      : (topReview?.why?.[0] ?? urgencyReason);

    visible.push({
      id: c.id,
      portfolioId: c.portfolio_id,
      name: c.client_name ?? "Homeowner",
      email: hasScope(access, "contact") ? (activeInbound ? activeInbound.contact_email : c.client_email ?? null) : null,
      phone: hasScope(access, "contact") ? (activeInbound ? activeInbound.contact_phone : c.client_phone ?? null) : null,
      address: hasScope(access, "property_snapshot")
        ? [c.address_line1, c.city, c.state].filter(Boolean).join(", ") || null
        : null,
      homeownerId: c.homeowner_id ?? null,
      inquirySnapshot: activeInbound?.shared_fields?.includes("value_equity") && activeInbound.shared_value_equity ? {
        estimatedValue: activeInbound.shared_value_equity.estimated_value ?? null,
        estimatedEquity: activeInbound.shared_value_equity.estimated_equity ?? null,
        capturedAt: activeInbound.shared_value_equity.captured_at ?? null,
      } : null,
      access,
      permissions: perm,
      channels: {
        call: channels.includes("call"),
        text: channels.includes("text"),
        email: channels.includes("email"),
      },
      channelReasons,
      estimatedValueCents: value,
      valueSource,
      dataGap,

      estimatedBalanceCents: balance,
      estimatedEquityCents: equity,
      estimatedLtvPct: ltv,
      valueConfidence: money.valueConfidence,
      equityWithheldReason: money.equityWithheldReason,
      purchaseDateOnRecord: money.purchaseDate,
      loanAgeYears,
      recordedRatePct: hasScope(access, "mortgage") ? (canonical?.ratePct ?? null) : null,
      equityInferredNoLien: Boolean(canonical?.equityInferredNoLien),
      tenureYears,
      lastContactAt: lastAt,
      engagedRecently: Boolean(engagementLine),
      engagementLine,
      askedToConnect,
      annualReviewDue,
      reviews,
      priority,
      band: temperature,

      temperature,
      urgencyReason,
      rank: dailyRankScore({ askedToConnect, contactable, priority }),
      contactable,
      whyToday,
      objective: objectiveFor(topReview?.type),
      recommendedAction: openNextStep?.label ?? topReview?.action ?? "Send their home update",
      opener: openerFor({
        firstName: (c.client_name ?? "").split(" ")[0] ?? "",
        askedToConnect,
        reviewType: topReview?.type ?? null,
      }),
      openNextStep,
      lastOutcome: last ? { stage: last.stage, occurredAt: last.occurred_at } : null,
      lastConversation: (() => {
        const cv = lastConvoByClient.get(c.id);
        return cv
          ? {
              summary: cv.summary as string,
              opener: (cv.suggested_opener as string | null) ?? null,
              reason: (cv.follow_up_reason as string | null) ?? null,
              timeframeText: (cv.follow_up_timeframe_text as string | null) ?? null,
            }
          : null;
      })(),
      cadence: plan?.cadence ?? "active",
    });
  }

  visible.sort(compareDaily);

  const askedToConnect = visible
    .filter((v) => v.askedToConnect)
    .map((v) => {
      const req = v.homeownerId ? requestByHomeowner.get(v.homeownerId) : null;
      return {
        clientId: v.id,
        portfolioId: v.portfolioId,
        name: v.name,
        askedAbout: inboundByClient.has(v.id) ? "financing" : (req?.context as any)?.topic ?? "Asked to connect",
        note: (req?.context as any)?.note ?? null,
        requestedAt: req?.granted_at ?? null,
        authorized: (req?.scope ?? []) as string[],
        channels: v.channels,
        why: v.reviews[0]?.why ?? [],
      };
    });

  const deliveryCounts: Record<string, number> = {};
  for (const e of (delivery ?? []) as any[]) {
    deliveryCounts[e.event_type] = (deliveryCounts[e.event_type] ?? 0) + (e.quantity ?? 1);
  }

  // Relationships handled today: distinct named homeowners with a recorded
  // outcome dated today. Counted across the whole book, never only the current
  // queue — logging an outcome legitimately removes someone from the queue and
  // that must not erase the fact that they were handled.
  const visibleIds = new Set(visible.map((v) => v.id));
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const handledIds = new Set<string>();
  for (const o of (outcomes ?? []) as any[]) {
    if (!o.occurred_at || !visibleIds.has(o.portfolio_client_id)) continue;
    if (new Date(o.occurred_at).getTime() >= startOfDay.getTime())
      handledIds.add(o.portfolio_client_id);
  }

  // Greeting name only — nothing else about the signed-in user is returned.
  const { data: me } = opts.factsOnly
    ? { data: null }
    : await admin().from("profiles").select("full_name").eq("id", userId).maybeSingle();
  const lenderFirstName = ((me as any)?.full_name ?? "").trim().split(/\s+/)[0] || null;

  // Prospecting is suppressed once a relationship is in a live workflow, but a
  // scheduled administrative step still surfaces — that is real work, not a pitch.
  const dueNow = (v: LenderClientRow) =>
    Boolean(v.openNextStep?.dueAt && new Date(v.openNextStep.dueAt).getTime() <= Date.now());

  const queue = visible.filter(
    (v) =>
      v.access.inQueue &&
      (v.askedToConnect || !closedOrDeclined.has(v.id)) &&
      (v.reviews.length > 0 || v.openNextStep) &&
      (v.askedToConnect || !prospectingSuppressed(v) || dueNow(v)),
  );
  const daily = queue.slice(0, 10);
  const followUpsDue = visible.filter(dueNow).length;

  return {
    org: { id: scope.orgId, name: scope.orgName, isManager: scope.isManager },
    lender: { firstName: lenderFirstName },
    books: scope.books,
    metrics: {
      homeownersMonitored: rows.filter((c) => !c.archived_at).length,
      /** Number of signals/review opportunities — NOT a count of people. */
      changesDetected: visible.reduce((n, v) => n + v.reviews.length, 0),
      /** Distinct homeowners carrying at least one signal. */
      relationshipsWithSignals: visible.filter((v) => v.reviews.length > 0).length,
      reviewOpportunities: queue.length,
      askedToConnect: askedToConnect.length,
      engagedThisMonth: visible.filter((v) => v.engagedRecently).length,
      followUpsDue,
      needsAttentionToday: daily.length,
      /** Distinct named homeowners with an outcome recorded today, book-wide. */
      relationshipsHandledToday: handledIds.size,
      archived: archivedCount,
    },
    counts: {
      hot: queue.filter((v) => v.band === "hot").length,
      warm: queue.filter((v) => v.band === "warm").length,
      nurture: queue.filter((v) => v.band === "nurture").length,
    },
    take: buildTake(daily, askedToConnect.length, queue.length),
    aggregateOnly: aggregate,
    serviceDelivery: deliveryCounts,
    askedToConnectList: askedToConnect,
    daily,
    dailyTotal: queue.length,
    queue,
    book: visible,
  };
}

/**
 * SuCasa's Take — a short read of today's list, assembled only from facts
 * already permitted for this lender. No claim is added that isn't on a card.
 */
function buildTake(daily: LenderClientRow[], requests: number, total: number): string {
  if (!daily.length)
    return "Your book is quiet today. Nothing needs a call — SuCasa keeps watching for changes.";
  const parts: string[] = [];
  if (requests > 0)
    parts.push(
      `${requests} homeowner${requests === 1 ? "" : "s"} asked to hear from you — start there.`,
    );
  const names = daily.slice(0, 3).map((d) => d.name.split(" ")[0]).filter(Boolean);
  parts.push(
    `I reviewed your book and put ${Math.min(daily.length, 10)} of ${total} homeowners in front of you today, starting with ${names.join(", ")}.`,
  );
  const lead = daily[0];
  if (lead) parts.push(`${lead.name.split(" ")[0]}: ${lead.whyToday}`);
  return parts.join(" ");
}

/**
 * Build lender review opportunities. A review only exists when the specific
 * facts behind it are present — generic property data never creates a mortgage
 * product review on its own.
 */
/**
 * No active lien: equity ≈ value, but never phrase it as a share of the home's
 * value or as borrowable headroom.
 */
export function rewriteNoLienEquity(why: string[], equityCents: number | null): string[] {
  const touches = (l: string) => /% of (your|the) home'?s value|cash-out headroom|loan-to-value/i.test(l);
  if (!why.some(touches)) return why;
  const kept = why.filter((l) => !touches(l) && !/of estimated equity$/i.test(l));
  const lines = [
    ...(equityCents != null ? [`Estimated equity approximately ${dollars(equityCents)}.`] : []),
    "No active mortgage or lien was found in the current property record.",
  ];
  return [...lines, ...kept.filter((l) => !/estimated equity/i.test(l))].slice(0, 2);
}

export function buildReviews(input: {
  clientId: string;
  legacy: any[];
  facts: Partial<Record<PermittedRankingInput, unknown>>;
  value: number | null;
  equity: number | null;
  ltv: number | null;
  /** True only when an earlier saved figure supports a growth/change claim. */
  historicalComparison?: boolean;
  loanAgeYears: number | null;
  /** Recorded rate tied to the same active lien; null when none on record. */
  recordedRatePct?: number | null;
  /** Valuation present but no active mortgage/open lien in the property record. */
  rateFromRecord?: boolean;
  noActiveLien?: boolean;
  rawEquity?: number | null;
  tenureYears: number | null;
  engagementLine: string | null;
  askedToConnect: boolean;
  worked: boolean;
  daysSinceContact: number | null;
}): ReviewCard[] {
  const out: ReviewCard[] = [];
  const basePriorities = new Map<ReviewType, number>();
  const recentPurchase = input.tenureYears != null && input.tenureYears >= 0 && input.tenureYears < 0.5;
  const push = (
    type: ReviewType,
    reasonCodes: string[],
    sourceFields: PermittedRankingInput[],
    why: string[],
    base: number,
  ) => {
    if (!supportsReview(type, input.facts)) return;
    if (type === "recent_purchase" && !recentPurchase) return;
    if (input.noActiveLien && ["equity_review", "equity_milestone", "home_equity_conversation", "refinance_review"].includes(type)) return;
    if (out.some((r) => r.type === type)) return;
    // Amount-only equity reviews are fallbacks, including saved legacy signals.
    // Keep their base below supported mortgage and ownership check-ins.
    if (type === "equity_review") base = Math.min(base, 30);
    if (type === "home_equity_conversation") base = Math.min(base, 35);
    basePriorities.set(type, base);
    const meta = REVIEW_TYPES[type];
    out.push({
      id: `${input.clientId}:${type}`,
      type,
      label: meta.label,
      blurb: meta.blurb,
      action: meta.action,
      reasonCodes,
      sourceFields,
      why,
      priority: contactPriority(base, input),
    });
  };

  const equityPct = input.value && input.equity != null ? input.equity / input.value : null;

  // A review of the current estimate. The amount alone says nothing about an
  // increase or a milestone, so neither the code nor the wording claims one.
  if (input.equity != null && input.equity > 5_000_000) {
    push(
      "equity_review",
      ["equity_estimate_present"],
      ["estimated_equity", "estimated_value"],
      [`Current estimated equity of ${dollars(input.equity)} on a modeled value of ${dollars(input.value)}.`],
      30,
    );
  }
  // Milestones need an earlier saved figure; `supportsReview` also requires
  // the `equity_change` fact, which only exists with that history.
  if (input.historicalComparison && equityPct != null && equityPct >= 0.4) {
    push(
      "equity_milestone",
      ["equity_share_milestone"],
      ["estimated_equity", "estimated_ltv"],
      [`Estimated equity crossed ${Math.round(equityPct * 100)}% of estimated value.`],
      58,
    );
  }
  if (input.ltv != null && input.ltv <= 70 && input.equity != null) {
    push(
      "home_equity_conversation",
      ["low_estimated_ltv"],
      ["estimated_equity", "estimated_ltv"],
      [`Estimated loan-to-value of ${input.ltv}% may support a conversation about options.`],
      35,
    );
  }
  if (input.loanAgeYears != null && input.loanAgeYears >= 3) {
    push(
      "mortgage_checkup",
      ["loan_seasoning"],
      ["loan_age"],
      [
        `Recorded mortgage information is approximately ${input.loanAgeYears} years old and may be worth reviewing with the homeowner.`,
      ],
      48,
    );
  }
  // Refinance language needs a recorded rate on the same active loan — age alone
  // only supports the broader Mortgage review above.
  const hasRecordedRate = input.recordedRatePct != null && Number.isFinite(input.recordedRatePct) && input.recordedRatePct > 0 && !input.noActiveLien;
  if (
    hasRecordedRate &&
    input.loanAgeYears != null &&
    input.loanAgeYears >= 5 &&
    input.facts.estimated_mortgage_balance != null
  ) {
    push(
      "refinance_review",
      ["loan_seasoning", "recorded_mortgage_present", "recorded_rate_present"],
      ["estimated_mortgage_balance", "loan_age"],
      [`${input.rateFromRecord ? "Recorded rate" : "Rate on file from your upload"}: ${input.recordedRatePct}% on a loan about ${input.loanAgeYears} years old.`],
      64,
    );
  }
  if (input.tenureYears != null && input.tenureYears >= 7 && input.equity != null) {
    push(
      "move_planning",
      ["long_tenure", "estimated_equity_present"],
      ["tenure_years", "estimated_equity"],
      [`${Math.round(input.tenureYears)} years in the home with estimated equity of ${dollars(input.equity)}.`],
      46,
    );
  }
  if (recentPurchase) {
    push(
      "recent_purchase",
      ["recent_recorded_purchase"],
      ["tenure_years"],
      ["A purchase is recorded within the past six months; confirm the timing and ask how settling in is going."],
      56,
    );
  }
  if (
    input.tenureYears != null &&
    Math.round(input.tenureYears) >= 1 &&
    Math.abs(input.tenureYears - Math.round(input.tenureYears)) < 0.09
  ) {
    push(
      "ownership_anniversary",
      ["ownership_anniversary"],
      ["tenure_years"],
      [`${Math.round(input.tenureYears)} year homeownership anniversary.`],
      54,
    );
  }
  if (input.historicalComparison && input.value != null && input.value >= 50_000_000) {
    push(
      "value_milestone",
      ["value_threshold_crossed"],
      ["estimated_value", "value_change"],
      [`Estimated value is around ${dollars(input.value)}.`],
      42,
    );
  }

  // Preserve detections the existing engine already made, in lender wording.
  for (const o of input.legacy) {
    if (!lenderLegacyAllowed(o, input.facts)) continue;
    let type = CATEGORY_TO_REVIEW[o.category];
    if (!type) continue;
    let why: string[] = lenderSafeReasons(o.reasons ?? []).slice(0, 2);
    if (type === "refinance_review" && !hasRecordedRate) {
      // No recorded rate: never carry "rate looks refinanceable" style copy.
      if (input.loanAgeYears == null) continue;
      type = "mortgage_checkup";
      why = [
        `Recorded mortgage information is approximately ${input.loanAgeYears} years old and may be worth reviewing with the homeowner.`,
      ];
    }
    if (input.noActiveLien) why = rewriteNoLienEquity(why, input.rawEquity ?? null);
    // Saved detections keep only the lines the evidence supports: no growth,
    // milestone or ownership wording without history or a recorded purchase.
    const support = {
      historicalComparison: Boolean(input.historicalComparison),
      ownershipKnown: input.tenureYears != null,
      equityKnown: input.equity != null || Boolean(input.noActiveLien),
    };
    why = why.filter((line) => checkClaimSupport(line, support).ok);
    if (!why.length) continue;
    push(
      type,
      (o.reason_codes ?? []).length ? o.reason_codes : [`signal_${o.category}`],
      (o.source_fields ?? []) as PermittedRankingInput[],
      why,
      Math.min(70, Math.max(30, o.score ?? 40)),
    );
  }

  if (input.engagementLine) {
    for (const r of out) r.why = [...r.why, input.engagementLine];
  }

  // Contact boosts can cap multiple reviews at 100. Preserve the more specific
  // base ordering in that case instead of falling back to insertion order.
  return out.sort((a, b) => b.priority - a.priority ||
    basePriorities.get(b.type)! - basePriorities.get(a.type)!).slice(0, 4);
}

/**
 * Contact priority: how timely a relationship touch is. Never a credit,
 * approval or qualification score, and never influenced by sponsorship, agent
 * connections or any protected characteristic or proxy.
 */
function contactPriority(
  base: number,
  i: { engagementLine: string | null; askedToConnect: boolean; worked: boolean; daysSinceContact: number | null },
) {
  let n = base;
  if (i.askedToConnect) n += 35;
  if (i.engagementLine) n += 22;
  if (i.daysSinceContact == null) n += 5;
  else if (i.daysSinceContact < 7) n -= 25;
  else if (i.daysSinceContact > 60) n += 8;
  if (i.worked) n -= 12;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** Canonical cents in, one display string out. Shared with every lender card. */
function dollars(cents: number | null) {
  return formatMoney(centsFromCents(cents), "an unknown amount");
}

/** Fetch one homeowner through the gate; returns null when not permitted. */
export async function readLenderHomeowner(supabase: any, userId: string, clientId: string) {
  const ws = await readLenderWorkspace(supabase, userId);
  if (!ws) return null;
  return ws.book.find((c) => c.id === clientId) ?? null;
}

/**
 * Client ids a lender may work individually, used by the shared action queue so
 * no legacy caller can bypass the gate.
 */
export async function permittedLenderClientIds(
  supabase: any,
  userId: string,
): Promise<Set<string>> {
  const ws = await readLenderWorkspace(supabase, userId);
  return new Set((ws?.book ?? []).filter((c) => c.access.inQueue).map((c) => c.id));
}


export function eligibleForDiscoveryOutcome(c: LenderClientRow) {
  return c.contactable && !prospectingSuppressed(c) && c.reviews.length > 0;
}

export function prospectingSuppressed(v: Pick<LenderClientRow, "lastOutcome">) {
  return Boolean(v.lastOutcome && SUPPRESSED_STAGES.includes(v.lastOutcome.stage as OutcomeStage));
}
