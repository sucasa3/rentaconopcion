/**
 * Next Best Action engine — server-only.
 *
 * Turns the opportunities SuCasa already detects into a ranked daily work
 * queue: who to contact, why, on which channel, with a draft ready to send,
 * plus one-tap outcome logging and a funnel rollup.
 */

import {
  contactKeyFor,
  recipeFor,
  rankScore,
  temperatureFor,
  whyLine,
  type Audience,
  type Temperature,
  type OutcomeStage,
} from "@/lib/next-best-action";
import { selectInChunks } from "@/lib/chunked-in";
import { categoryLabel } from "@/lib/opportunities";
import { evaluateAgentChannels, type ChannelOption } from "@/lib/contact-channels";
import { MODEL_LIGHT } from "@/lib/documents-ai.server";
import { clientFactsFor } from "@/lib/client-facts.server";
import { emptyClientFacts, type ClientFacts } from "@/lib/client-facts";
import { lenderNarrativeFacts, lenderSafeReasons, PHYSICAL_HOME } from "@/lib/lender-privacy";
import {
  buildNarrative,
  copyAgreesWithFacts,
  narrativeFactSheet,
  type Narrative,
} from "@/lib/opportunity-narrative";

const GATEWAY_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";

// ---------------------------------------------------------------------------
// Scope
// ---------------------------------------------------------------------------

export interface Scope {
  orgIds: string[];
  bookIds: string[];
  orgByBook: Map<string, string>;
  isManager: boolean;
}

export async function resolveScope(
  supabase: any,
  userId: string,
  orgType: Audience,
): Promise<Scope> {
  // Scoped to the caller's own memberships, admins included; cross-org
  // administration uses separate admin screens.
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  const { data: members } = await supabase
    .from("lender_members")
    .select("lender_org_id, role, lender_orgs(id, org_type)")
    .eq("user_id", userId);
  const mine = (members ?? []).filter((m: any) => m.lender_orgs?.org_type === orgType);
  const orgIds: string[] = mine.map((m: any) => m.lender_org_id);
  const isManager =
    Boolean(isAdmin && mine.length) || mine.some((m: any) => ["owner", "admin", "manager"].includes(m.role));
  if (!orgIds.length) {
    return { orgIds: [], bookIds: [], orgByBook: new Map(), isManager };
  }

  const { data: portfolios } = await supabase
    .from("lender_portfolios")
    .select("id, lender_org_id, assigned_user_id")
    .in("lender_org_id", orgIds);
  const visible = (portfolios ?? []).filter(
    (p: any) => isManager || !p.assigned_user_id || p.assigned_user_id === userId,
  );
  return {
    orgIds,
    bookIds: visible.map((p: any) => p.id),
    orgByBook: new Map(visible.map((p: any) => [p.id, p.lender_org_id])),
    isManager,
  };
}

// ---------------------------------------------------------------------------
// The queue
// ---------------------------------------------------------------------------

export interface QueueItem {
  opportunityId: string;
  orgId: string;
  clientId: string;
  portfolioId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  activated: boolean;
  category: string;
  categoryLabel: string;
  /**
   * Identity key grouping every property row that belongs to the same
   * person (email, else phone, else normalized name). One person appears
   * once in the queue no matter how many homes are on the list.
   */
  contactKey: string;
  /** How many property rows on this book belong to the same person. */
  propertyCount: number;
  score: number;
  strength: string;
  reasons: string[];
  temperature: Temperature;
  rank: number;
  channel: "call" | "text" | "email";
  headline: string;
  ask: string;
  why: string;
  engagedRecently: boolean;
  engagementLine: string | null;
  lastContactAt: string | null;
  lastOutcome: OutcomeStage | null;
  nextStepDueAt: string | null;
  /**
   * Latest post-call conversation for this homeowner, if any. Purely
   * presentational context (why now / what was discussed / suggested opener);
   * ranking is unchanged.
   */
  lastConversation: {
    summary: string;
    opener: string | null;
    reason: string | null;
    timeframeText: string | null;
  } | null;
  /**
   * Server-authoritative channel decisions. The client renders these and never
   * re-derives permission. Null for audiences that keep their own channel UI.
   */
  channels: ChannelOption[] | null;
  draftSubject: string | null;
  draftBody: string | null;
  shared: boolean;
  /** Canonical fact snapshot — the only numbers any surface may display. */
  facts: ClientFacts;
  /** The one role-correct story for this homeowner. */
  narrative: Narrative;
}

export interface QueueResult {
  items: QueueItem[];
  counts: {
    hot: number;
    warm: number;
    nurture: number;
    engaged: number;
    readyToContact: number;
    /** Genuine total of people worth attention, before any display limit. */
    total: number;
  };
  yesterday: { sent: number; opened: number; clicked: number; replied: number };
  /**
   * Recorded touches from the last 48 hours, for this professional's own
   * visible homeowners. The client turns these into a "handled today" count in
   * the viewer's own timezone — no server-local midnight is assumed.
   */
  recentOutcomes: { clientId: string; occurredAt: string }[];
}

const DAY = 24 * 60 * 60 * 1000;

export async function buildActionQueue(
  supabase: any,
  userId: string,
  orgType: Audience,
  limit = 40,
): Promise<QueueResult> {
  const empty: QueueResult = {
    items: [],
    counts: { hot: 0, warm: 0, nurture: 0, engaged: 0, readyToContact: 0, total: 0 },
    yesterday: { sent: 0, opened: 0, clicked: 0, replied: 0 },
    recentOutcomes: [],
  };

  const scope = await resolveScope(supabase, userId, orgType);
  if (!scope.bookIds.length) return empty;

  const { data: clients } = await supabase
    .from("lender_portfolio_clients")
    .select(
      "id, portfolio_id, client_name, client_email, client_phone, address_line1, city, state, homeowner_id, relationship_basis",
    )
    .in("portfolio_id", scope.bookIds)
    .is("archived_at", null);
  let rows = clients ?? [];
  if (!rows.length) return empty;

  // Lender access gate: a homeowner may only appear by name in a lender's
  // queue when the lender has an independent basis. Sponsorship alone and an
  // agent connection alone never qualify. Applied here so every caller of the
  // queue — including older screens — passes through the same gate.
  if (orgType === "lender") {
    const { permittedLenderClientIds } = await import("@/lib/lender-workspace.server");
    const permitted = await permittedLenderClientIds(supabase, userId);
    rows = rows.filter((c: any) => permitted.has(c.id));
    if (!rows.length) return empty;
  }

  const clientById = new Map<string, any>(rows.map((c: any) => [c.id, c]));
  const clientIds = rows.map((c: any) => c.id);

  // One person can own several homes on the list: count property rows per
  // contact so the queue can show one card per person with the real count.
  const propertyCountByContact = new Map<string, number>();
  for (const c of rows) {
    const k = contactKeyFor(c);
    propertyCountByContact.set(k, (propertyCountByContact.get(k) ?? 0) + 1);
  }


  // Channel permission + suppression records. Consent metadata stays on the
  // server; only the resulting decision is sent to the client.
  const channelPerms = await selectInChunks(clientIds, (b) =>
    supabase
      .from("outreach_channel_permissions")
      .select(
        "portfolio_client_id, email_allowed, sms_allowed, phone_allowed, automated_contact_allowed, do_not_call, do_not_text, do_not_email, consent_source, consent_basis, consent_at",
      )
      .in("portfolio_client_id", b),
  );
  const permByClient = new Map<string, any>(
    (channelPerms ?? []).map((p: any) => [p.portfolio_client_id, p]),
  );

  // A person's own communication preference is folded in here, so the call
  // queue and every recommended next step honour it. The stricter of the
  // organization permission and the person's preference always wins, and the
  // professional only ever sees the resulting decision.
  {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { personChannelBlocks } = await import("@/lib/messaging-policy.server");
    const blocks = await personChannelBlocks(
      supabaseAdmin,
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

  const byDesc = (k: string) => (a: any, b: any) => String(b[k] ?? "").localeCompare(String(a[k] ?? ""));
  const opps = (
    await selectInChunks(clientIds, (b) =>
      supabase
        .from("homeowner_opportunities")
        .select("id, portfolio_client_id, org_id, category, strength, score, reasons")
        .in("portfolio_client_id", b)
        .eq("state", "open")
        .order("score", { ascending: false })
        .limit(400),
    )
  )
    .sort((a: any, b: any) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 400);

  const since = new Date(Date.now() - 30 * DAY).toISOString();
  const [events, messages, outcomes, shared] = await Promise.all([
    selectInChunks(clientIds, (b) =>
      supabase
        .from("outreach_events")
        .select("portfolio_client_id, event, occurred_at")
        .in("portfolio_client_id", b)
        .gte("occurred_at", since),
    ),
    selectInChunks(clientIds, (b) =>
      supabase
        .from("outreach_messages")
        .select("portfolio_client_id, sent_at, created_at")
        .in("portfolio_client_id", b)
        .order("created_at", { ascending: false })
        .limit(500),
    ).then((r) => r.sort(byDesc("created_at")).slice(0, 500)),
    selectInChunks(clientIds, (b) =>
      supabase
        .from("opportunity_outcomes")
        .select("portfolio_client_id, opportunity_id, stage, occurred_at, next_step_due_at")
        .in("portfolio_client_id", b)
        .order("occurred_at", { ascending: false })
        .limit(500),
    ).then((r) => r.sort(byDesc("occurred_at")).slice(0, 500)),
    selectInChunks(clientIds, (b) =>
      supabase.from("shared_opportunities").select("portfolio_client_id, status").in("portfolio_client_id", b),
    ),
  ]);

  const engaged = new Map<string, string>();
  for (const e of events ?? []) {
    if (["open", "click", "reply"].includes(e.event)) {
      const age = Date.now() - new Date(e.occurred_at).getTime();
      if (age <= 14 * DAY && !engaged.has(e.portfolio_client_id)) {
        engaged.set(
          e.portfolio_client_id,
          e.event === "reply"
            ? "Replied to your last message"
            : e.event === "click"
              ? "Clicked your last email"
              : "Opened your last email",
        );
      }
    }
  }

  const lastContact = new Map<string, string>();
  for (const m of messages ?? []) {
    const at = m.sent_at ?? m.created_at;
    if (at && !lastContact.has(m.portfolio_client_id)) lastContact.set(m.portfolio_client_id, at);
  }

  const lastOutcomeByOpp = new Map<string, { stage: OutcomeStage; next_step_due_at: string | null }>();
  const workedClients = new Set<string>();
  for (const o of outcomes ?? []) {
    workedClients.add(o.portfolio_client_id);
    if (o.opportunity_id && !lastOutcomeByOpp.has(o.opportunity_id))
      lastOutcomeByOpp.set(o.opportunity_id, o);
  }

  const sharedClients = new Set((shared ?? []).map((s: any) => s.portfolio_client_id));

  const { data: cachedActions } = await supabase
    .from("opportunity_actions")
    .select("opportunity_id, draft_subject, draft_body")
    .in("org_id", scope.orgIds)
    .eq("audience", orgType)
    .limit(500);
  const draftByOpp = new Map<string, any>(
    (cachedActions ?? []).map((a: any) => [a.opportunity_id, a]),
  );

  // Canonical facts for every homeowner in the queue. One read, one source —
  // no surface below recomputes value, balance, equity, LTV or tenure.
  const factsByClient = await clientFactsFor(supabase, rows as any[]);

  // Latest post-call conversation per homeowner — context for the card, not
  // an input to ranking.
  // Scoped by org (not a large id IN filter, which can overflow the request URL).
  const { data: convos } = clientIds.length
    ? await supabase
        .from("professional_conversations")
        .select(
          "portfolio_client_id, summary, suggested_opener, follow_up_reason, follow_up_timeframe_text",
        )
        .in("org_id", scope.orgIds)
        .order("created_at", { ascending: false })
        .limit(1000)
    : { data: [] as any[] };

  const lastConvoByClient = new Map<string, any>();
  for (const cv of (convos ?? []) as any[]) {
    if (!lastConvoByClient.has(cv.portfolio_client_id))
      lastConvoByClient.set(cv.portfolio_client_id, cv);
  }


  // Every open category for a homeowner, so the narrative can pick ONE story
  // instead of showing competing ones. Stored categories are untouched.
  const categoriesByClient = new Map<string, string[]>();
  for (const o of opps ?? []) {
    const list = categoriesByClient.get(o.portfolio_client_id) ?? [];
    if (!list.includes(o.category)) list.push(o.category);
    categoriesByClient.set(o.portfolio_client_id, list);
  }

  const items: QueueItem[] = [];
  for (const o of opps ?? []) {
    const c = clientById.get(o.portfolio_client_id);
    if (!c) continue;
    const lastAt = lastContact.get(c.id) ?? null;
    const daysSinceContact = lastAt
      ? Math.floor((Date.now() - new Date(lastAt).getTime()) / DAY)
      : null;
    const engagementLine = engaged.get(c.id) ?? null;
    const rankInput = {
      score: o.score ?? 0,
      strength: o.strength ?? "emerging",
      engagedRecently: Boolean(engagementLine),
      daysSinceContact,
      worked: workedClients.has(c.id),
    };
    const recipe = recipeFor(o.category, orgType);
    const draft = draftByOpp.get(o.id);
    if (orgType === "lender" && PHYSICAL_HOME.test(o.category)) continue;
    const rawFacts = factsByClient.get(c.id) ?? emptyClientFacts(c.id);
    const facts = orgType === "lender" ? lenderNarrativeFacts(rawFacts) : rawFacts;
    const narrative = buildNarrative({
      role: orgType === "agent" ? "agent" : "lender",
      facts,
      categories: categoriesByClient.get(c.id) ?? [o.category],
      firstName: String(c.client_name ?? "").trim().split(/\s+/)[0] ?? null,
      engagementLine,
    });
    const draftOk =
      Boolean(draft?.draft_body) &&
      copyAgreesWithFacts(
        `${draft?.draft_subject ?? ""} ${draft?.draft_body ?? ""}`,
        facts,
        orgType === "agent" ? "agent" : "lender",
        { address: [c.address_line1, c.city, c.state].filter(Boolean).join(", ") || null },
      ).ok;
    items.push({
      facts,
      narrative,
      opportunityId: o.id,
      orgId: o.org_id ?? scope.orgByBook.get(c.portfolio_id) ?? scope.orgIds[0]!,
      clientId: c.id,
      portfolioId: c.portfolio_id ?? null,
      name: c.client_name ?? "Homeowner",
      email: c.client_email ?? null,
      phone: c.client_phone ?? null,
      address: [c.address_line1, c.city, c.state].filter(Boolean).join(", ") || null,
      activated: Boolean(c.homeowner_id),
      // Raw stored category is preserved; only the label shown to this role
      // changes, so an agent never reads "HELOC opportunity".
      category: o.category,
      categoryLabel: narrative.headline,
      contactKey: contactKeyFor(c),
      propertyCount: propertyCountByContact.get(contactKeyFor(c)) ?? 1,
      score: o.score ?? 0,
      strength: o.strength ?? "emerging",
      reasons: orgType === "lender" ? lenderSafeReasons(o.reasons ?? []) : o.reasons ?? [],
      temperature: temperatureFor(rankInput),
      rank: rankScore(rankInput),
      channel: recipe.channel,
      headline: narrative.headline,
      ask: narrative.howToBeUseful,
      why: narrative.whyNow,
      engagedRecently: Boolean(engagementLine),
      engagementLine,
      lastContactAt: lastAt,
      lastOutcome: lastOutcomeByOpp.get(o.id)?.stage ?? null,
      nextStepDueAt: lastOutcomeByOpp.get(o.id)?.next_step_due_at ?? null,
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
      channels:
        orgType === "agent"
          ? evaluateAgentChannels({
              relationshipBasis: c.relationship_basis ?? null,
              hasPhone: Boolean(c.client_phone),
              hasEmail: Boolean(c.client_email),
              permission: permByClient.get(c.id) ?? null,
              recommended: recipe.channel,
            })
          : null,
      // A cached draft is only shown when it still agrees with the canonical
      // snapshot and with this role's language rules. Legacy drafts written
      // before the canonical refactor are dropped, never displayed.
      draftSubject: draftOk ? draft?.draft_subject ?? null : null,
      draftBody: draftOk ? draft?.draft_body ?? null : null,
      shared: sharedClients.has(c.id),
    });
  }

  // One action per homeowner: keep their highest-ranked opportunity.
  const bestByClient = new Map<string, QueueItem>();
  for (const it of items) {
    const cur = bestByClient.get(it.clientId);
    if (!cur || it.rank > cur.rank) bestByClient.set(it.clientId, it);
  }
  // Then one card per PERSON: several property rows for the same contact
  // collapse into their single best opportunity (the card still shows how
  // many homes they have on the list).
  const bestByContact = new Map<string, QueueItem>();
  for (const it of bestByClient.values()) {
    const cur = bestByContact.get(it.contactKey);
    if (!cur || it.rank > cur.rank) bestByContact.set(it.contactKey, it);
  }
  const deduped = [...bestByContact.values()]
    .filter((i) => i.lastOutcome !== "closed" && i.lastOutcome !== "not_interested")
    .sort((a, b) => b.rank - a.rank);

  const dayStart = new Date(Date.now() - DAY).toISOString();
  const recentSince = new Date(Date.now() - 2 * DAY).toISOString();
  const y = { sent: 0, opened: 0, clicked: 0, replied: 0 };
  for (const e of events ?? []) {
    if (e.occurred_at < dayStart) continue;
    if (e.event === "sent") y.sent++;
    else if (e.event === "open") y.opened++;
    else if (e.event === "click") y.clicked++;
    else if (e.event === "reply") y.replied++;
  }

  return {
    items: deduped.slice(0, limit),
    counts: {
      hot: deduped.filter((i) => i.temperature === "hot").length,
      warm: deduped.filter((i) => i.temperature === "warm").length,
      nurture: deduped.filter((i) => i.temperature === "nurture").length,
      engaged: deduped.filter((i) => i.engagedRecently).length,
      readyToContact: deduped.filter((i) => i.temperature === "hot" && !i.lastOutcome).length,
      total: deduped.length,
    },
    yesterday: y,
    recentOutcomes: (outcomes ?? [])
      .filter((o: any) => o.occurred_at && o.occurred_at >= recentSince)
      .map((o: any) => ({ clientId: o.portfolio_client_id, occurredAt: o.occurred_at })),
  };
}

// ---------------------------------------------------------------------------
// Draft generation
// ---------------------------------------------------------------------------

const DRAFT_SYSTEM = `You write short, warm outreach messages for a real-estate agent or mortgage loan officer contacting a past client about their home.

Hard rules:
- Never say the homeowner qualifies for, is eligible for, is approved for, or needs anything. Only suggest a conversation.
- Never invent, recompute or estimate a number. Use ONLY the facts given, exactly as given. You may round them conversationally. If a fact is missing, leave it out.
- Never derive a new equity figure, loan-to-value or value. Never introduce a financial fact that is not listed.
- Keep the recommendation you are given. Do not swap it for a different topic.
- A real estate agent never recommends, describes or implies a loan product (HELOC, cash-out, refinance). If financing comes up, they suggest a licensed mortgage professional.
- No pressure, no hype, no exclamation marks, no emoji.
- 60-110 words for email, under 40 words for text.
- Plain language a fifth grader can read.
- End with a simple question or offer.
Return JSON: { "subject": string, "body": string }. For a text message the subject may be an empty string.`;

export async function generateDraft(input: {
  audience: Audience;
  channel: "call" | "text" | "email";
  clientName: string;
  category: string;
  reasons: string[];
  senderName: string | null;
  address: string | null;
  /** Canonical snapshot — the only numbers the model may use. */
  facts?: ClientFacts | null;
  /** The decided story. The model paraphrases the seed; it never re-decides. */
  narrative?: Narrative | null;
}): Promise<{
  subject: string;
  body: string;
  usage: { prompt: number; completion: number; total: number };
}> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) throw new Error("Drafting is not configured.");

  const firstName = (input.clientName ?? "").trim().split(/\s+/)[0] || "there";
  const prompt = [
    `Channel: ${input.channel === "text" ? "text message" : "email"}`,
    `Sender role: ${input.audience === "agent" ? "real estate agent" : "mortgage loan officer"}`,
    `Sender name: ${input.senderName ?? "their agent"}`,
    `Homeowner first name: ${firstName}`,
    input.address ? `Property: ${input.address}` : "",
    `Conversation topic: ${input.narrative?.headline ?? categoryLabel(input.category)}`,
    input.narrative ? `Why now: ${input.narrative.whyNow}` : "",
    input.narrative ? `How to be useful: ${input.narrative.howToBeUseful}` : "",
    input.narrative
      ? `Rewrite this opener naturally, keeping its meaning and every number exactly: ${input.narrative.openerSeed}`
      : "",
    input.facts
      ? `The ONLY facts you may state: ${
          Object.entries(narrativeFactSheet(input.facts))
            .map(([k, v]) => `${k}: ${v}`)
            .join("; ") || "none"
        }`
      : `Facts we may reference: ${input.reasons.slice(0, 3).join("; ") || "none"}`,
    input.narrative?.complianceNote ? `Compliance: ${input.narrative.complianceNote}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const res = await fetch(GATEWAY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Lovable-API-Key": apiKey },
    body: JSON.stringify({
      model: MODEL_LIGHT,
      messages: [
        { role: "system", content: DRAFT_SYSTEM },
        { role: "user", content: prompt },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "draft",
          schema: {
            type: "object",
            properties: { subject: { type: "string" }, body: { type: "string" } },
            required: ["subject", "body"],
            additionalProperties: false,
          },
          strict: false,
        },
      },
    }),
  });

  if (!res.ok) {
    if (res.status === 429) throw new Error("The assistant is busy — try again in a moment.");
    if (res.status === 402) throw new Error("AI credits are exhausted for this workspace.");
    throw new Error(`AI Gateway ${res.status}`);
  }
  const json: any = await res.json();
  const content: string = json?.choices?.[0]?.message?.content ?? "";
  let parsed: any = {};
  try {
    parsed = JSON.parse(content);
  } catch {
    const m = content.match(/\{[\s\S]*\}/);
    parsed = m ? JSON.parse(m[0]) : {};
  }
  const u = json?.usage ?? {};
  let subject = String(parsed.subject ?? "").slice(0, 160);
  let body = String(parsed.body ?? "").slice(0, 2000);

  // The model may only paraphrase. If it introduced a number that is not in
  // the canonical snapshot, or financing language an agent may not use, the
  // whole draft is replaced by the deterministic seed rather than edited.
  if (input.facts && input.narrative) {
    const check = copyAgreesWithFacts(
      `${subject} ${body}`,
      input.facts,
      input.audience === "agent" ? "agent" : "lender",
      { address: input.address },
    );
    if (!check.ok) {
      subject = input.channel === "text" ? "" : input.narrative.headline;
      body = input.narrative.openerSeed;
    }
  }

  return {
    subject,
    body,
    usage: {
      prompt: Number(u.prompt_tokens ?? 0),
      completion: Number(u.completion_tokens ?? 0),
      total: Number(u.total_tokens ?? 0),
    },
  };
}

/** Cache the recommended action + draft so re-rendering the card is free. */
export async function saveAction(args: {
  opportunityId: string;
  orgId: string;
  clientId: string;
  audience: Audience;
  temperature: Temperature;
  rank: number;
  channel: "call" | "text" | "email";
  actionKey: string;
  headline: string;
  why: string;
  subject?: string | null;
  body?: string | null;
  model?: string | null;
  /** The comparison rate this draft was written against, kept with the draft. */
  benchmark?: { ratePct: number; asOf: string; source: string } | null;
}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.from("opportunity_actions").upsert(
    {
      opportunity_id: args.opportunityId,
      org_id: args.orgId,
      portfolio_client_id: args.clientId,
      audience: args.audience,
      temperature: args.temperature,
      rank_score: args.rank,
      channel: args.channel,
      action_key: args.actionKey,
      headline: args.headline,
      why: args.why,
      draft_subject: args.subject ?? null,
      draft_body: args.body ?? null,
      draft_model: args.model ?? null,
      drafted_at: args.body ? new Date().toISOString() : null,
      benchmark_rate_pct: args.benchmark?.ratePct ?? null,
      benchmark_as_of: args.benchmark?.asOf ?? null,
      benchmark_source: args.benchmark?.source ?? null,
    },
    { onConflict: "opportunity_id,audience" },
  );
}
