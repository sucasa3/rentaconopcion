import { discoveryOptions, discoveryReminder } from "./discovery-outcome";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { COMPLIANCE_NOTES } from "@/lib/lender-access";

/** Today, Asked to Connect, the contact queue and My Book — all gated. */
export const getLenderWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ orgId: z.string().uuid().optional() }).parse(i))
  .handler(async ({ data, context }) => {
    const { readLenderWorkspace } = await import("./lender-workspace.server");
    return readLenderWorkspace(context.supabase, context.userId, { orgId: data.orgId ?? null });
  });

/** One homeowner's lender-side detail view, or an explanation when blocked. */
export const getLenderHomeowner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ clientId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { readLenderHomeowner } = await import("./lender-workspace.server");
    const person = await readLenderHomeowner(context.supabase, context.userId, data.clientId);
    if (!person)
      return {
        ok: false as const,
        reason:
          "This homeowner isn't in your own book, so their individual details can't be shown here.",
        person: null,
      };
    return { ok: true as const, reason: null, person };
  });

/**
 * 30-Second Brief — everything needed to start the call, with no AI wait and
 * no raw property data to interpret. Built only from permitted facts.
 */
export const getLenderQuickBrief = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ clientId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { readLenderHomeowner } = await import("./lender-workspace.server");
    const person = await readLenderHomeowner(context.supabase, context.userId, data.clientId);
    if (!person)
      return {
        ok: false as const,
        reason: "This homeowner isn't in your own book, so a brief can't be prepared here.",
        brief: null,
      };

    const { formatMoney, centsFromDollars } = await import("./money");
    const facts: string[] = [];
    if (person.estimatedValueCents != null)
      facts.push(
        `Estimated home value ${formatMoney(person.estimatedValueCents)}${
          person.valueConfidence === "low" ? " (low confidence)" : ""
        }`,
      );
    if (person.estimatedEquityCents != null)
      facts.push(
        `Estimated equity ${formatMoney(person.estimatedEquityCents)}${
          person.estimatedLtvPct != null ? ` (estimated LTV ${person.estimatedLtvPct}%)` : ""
        }`,
      );
    else if (person.equityWithheldReason) facts.push(person.equityWithheldReason);
    if (person.loanAgeYears != null) facts.push(`Mortgage is about ${person.loanAgeYears} years old`);
    if (person.tenureYears != null)
      facts.push(`Owned about ${person.tenureYears} years (recorded purchase)`);
    if (person.dataGap) facts.push(person.dataGap);
    if (person.inquirySnapshot?.estimatedValue != null) facts.push(`Homeowner-authorized request snapshot: estimated value ${formatMoney(centsFromDollars(person.inquirySnapshot.estimatedValue))}`);
    if (person.inquirySnapshot?.estimatedEquity != null) facts.push(`Homeowner-authorized request snapshot: estimated equity ${formatMoney(centsFromDollars(person.inquirySnapshot.estimatedEquity))}`);

    const relationship = person.lastContactAt
      ? `Last contact ${new Date(person.lastContactAt).toLocaleDateString()}`
      : "No recorded contact yet";

    return {
      ok: true as const,
      reason: null,
      brief: {
        name: person.name,
        whyHere: person.whyToday,
        whyToday: person.urgencyReason,
        facts: facts.slice(0, person.inquirySnapshot ? 7 : 4),
        relationship: person.engagementLine
          ? `${relationship} · ${person.engagementLine}`
          : relationship,
        objective: person.objective,
        recommendedAction: person.recommendedAction,
        opener: person.opener,
        metrics: {
          estimatedValueCents: person.estimatedValueCents,
          estimatedEquityCents: person.estimatedEquityCents,
          estimatedLtvPct: person.estimatedLtvPct,
          estimatedBalanceCents: person.estimatedBalanceCents,
          loanAgeYears: person.loanAgeYears,
          tenureYears: person.tenureYears,
          valueConfidence: person.valueConfidence,
          equityWithheldReason: person.equityWithheldReason,
          annualReviewDue: person.annualReviewDue,
          dataGap: person.dataGap,
          valueSource: person.valueSource,
        },
        reviews: person.reviews.slice(0, 3).map((review) => ({
          id: review.id,
          label: review.label,
          blurb: review.blurb,
          action: review.action,
          why: review.why.slice(0, 3),
        })),
        questions: [
          "Have your plans for the home changed at all this year?",
          "Is there a project or expense coming up you're thinking about?",
          "Would a walk-through of your current mortgage and estimated equity be useful?",
        ],
        channels: person.channels,
        channelReasons: person.channelReasons,
      },
    };
  });




/** Record channel permissions and suppression flags for a homeowner record. */
export const setOutreachPermissions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        clientId: z.string().uuid(),
        email_allowed: z.boolean().optional(),
        sms_allowed: z.boolean().optional(),
        phone_allowed: z.boolean().optional(),
        automated_contact_allowed: z.boolean().optional(),
        do_not_call: z.boolean().optional(),
        do_not_text: z.boolean().optional(),
        do_not_email: z.boolean().optional(),
        consent_source: z.string().max(120).optional(),
        consent_basis: z.string().max(120).optional(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { readLenderHomeowner } = await import("./lender-workspace.server");
    const person = await readLenderHomeowner(context.supabase, context.userId, data.clientId);
    if (!person) throw new Error("Not permitted");

    const { clientId, ...fields } = data;
    const { error } = await context.supabase.from("outreach_channel_permissions").upsert(
      {
        portfolio_client_id: clientId,
        homeowner_id: person.homeownerId,
        ...fields,
        consent_at: new Date().toISOString(),
      },
      { onConflict: "portfolio_client_id" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Homeowner Review Brief — the lender sibling of the agent's listing brief.
 *
 * Generation is instructed with the compliance rules, then the completed output
 * is validated for prohibited lending language AND for claims the saved
 * evidence does not support (growth, milestones, ownership timing, withheld
 * equity). The model is invoked at most once per request — the plain fetch
 * below has no retry of its own — and a failing draft or a failed call returns
 * the deterministic brief; nothing is rewritten or word-stripped. Nothing is
 * stored: every brief is built on request from current facts and stamped with
 * the rules version.
 */
export const generateHomeownerReviewBrief = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ clientId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { readLenderHomeowner } = await import("./lender-workspace.server");
    const { generateReviewBrief } = await import("./lender-review-brief");
    const { REVIEW_BRIEF_VERSION } = await import("./review-brief-format");
    const person = await readLenderHomeowner(context.supabase, context.userId, data.clientId);
    if (!person)
      return {
        brief:
          "This homeowner isn't in your own book, so a review can't be prepared for them here.",
        ai: false,
        version: REVIEW_BRIEF_VERSION,
        rejectedAttempts: 0,
        complianceNotes: COMPLIANCE_NOTES,
      };

    const apiKey = process.env["LOVABLE_API_KEY"];
    const generate = apiKey
      ? async (messages: { role: string; content: string }[]) => {
          const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({ model: "google/gemini-3-flash-preview", messages }),
          });
          if (!res.ok) return null;
          const json: any = await res.json();
          return (json?.choices?.[0]?.message?.content ?? "") as string;
        }
      : null;

    return generateReviewBrief(person, generate, async (attempt, violations) => {
      await context.supabase
        .from("compliance_language_violations")
        .insert({
          org_id: null,
          user_id: context.userId,
          surface: "homeowner_review_brief",
          attempt,
          violations: violations.map((v) => v.code),
          excerpt: violations[0]?.excerpt ?? null,
          resolved: false,
        })
        .then(() => undefined, () => undefined);
    });
  });

/**
 * Periodic fair-lending audit: confirms the live ranking inputs stay inside the
 * permitted set and reports the distribution of priorities being produced.
 */
export const auditLenderPrioritization = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ orgId: z.string().uuid().optional() }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    const { readLenderWorkspace } = await import("./lender-workspace.server");
    const ws = await readLenderWorkspace(context.supabase, context.userId, {
      orgId: data.orgId ?? null,
    });
    if (!ws) return null;

    const { auditRankingInputs } = await import("./lender-access");
    const fields = [...new Set(ws.book.flatMap((c) => c.reviews.flatMap((r) => r.sourceFields)))];
    const audit = auditRankingInputs(fields);

    return {
      isAdmin: Boolean(isAdmin),
      inputsUsed: fields,
      prohibitedInputsFound: audit.prohibited,
      unrecognisedInputs: audit.unrecognised,
      ok: audit.ok,
      distribution: ws.counts,
      reviewedHomeowners: ws.book.length,
      aggregateOnly: ws.aggregateOnly,
    };
  });

/**
 * Lender workflow outcome. Recorded for the lender's own pipeline only: it can
 * never create an agent reward, agent capacity, entitlement change or any
 * sponsorship benefit.
 */
export const logLenderOutcome = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        clientId: z.string().uuid(),
        stage: z.enum([
          "no_answer",
          "talked",
          "appointment",
          "application",
          "in_process",
          "closed",
          "not_interested",
          "follow_up",
        ]),
        note: z.string().max(500).optional(),
        discovery: discoveryOptions.optional(),
        followUpDays: z.number().int().min(1).max(365).optional(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { readLenderWorkspace, eligibleForDiscoveryOutcome } = await import("./lender-workspace.server");
    const ws = await readLenderWorkspace(context.supabase, context.userId);
    const person = ws?.book.find((c) => c.id === data.clientId);
    if (!ws || !person) throw new Error("Not permitted");

    // Administrative orchestration only. SuCasa schedules the follow-up,
    // updates prioritisation and moves the relationship cadence — it never
    // sends a message, text or call on the lender's behalf.
    const { nextStepFor } = await import("./lender-daily");
    const plan = nextStepFor(data.stage, { followUpDays: data.followUpDays });
    if (data.discovery && (!ws.queue.some((c) => c.id === person.id) || !eligibleForDiscoveryOutcome(person))) {
      throw new Error("This review is no longer available for follow-up.");
    }
    if (data.discovery) {
      const { data: unlocked } = await context.supabase
        .from("lender_discovery_results")
        .select("portfolio_client_id, lender_discoveries!inner(org_id)")
        .eq("portfolio_client_id", person.id)
        .eq("lender_discoveries.org_id", ws.org.id)
        .eq("revealed", true)
        .maybeSingle();
      if (!unlocked) throw new Error("This review is no longer unlocked.");
    }
    const customDueAt = data.discovery ? discoveryReminder(data.stage, data.discovery) : null;
    const dueAt = customDueAt ?? new Date(Date.now() + plan.dueInDays * 864e5).toISOString();

    const { error } = await context.supabase.from("opportunity_outcomes").insert({
      org_id: ws.org.id,
      portfolio_client_id: data.clientId,
      stage: data.stage,
      note: data.note ?? null,
      actor_user_id: context.userId,
      next_step: plan.nextStep,
      next_step_due_at: dueAt,
    });
    if (error) throw new Error(error.message);
    return {
      ok: true,
      nextStep: plan.nextStep,
      dueAt,
      cadence: plan.cadence,
      confirmation: customDueAt ? "Follow-up scheduled." : plan.confirmation,
    };
  });
