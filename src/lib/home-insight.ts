/**
 * The ONE recommendation or discovery the Home screen shows. Fixed wording
 * from data already loaded: no model call, no lookup, nothing invented. A fact
 * that is not on record simply produces no candidate.
 *
 * Order: urgent inspection findings → time-sensitive maintenance → the
 * homeowner's saved priorities and goals → financial opportunities →
 * discoveries from the property's records → helpful confirmations.
 */
import { propertyKey } from "@/lib/homeowner-facts";
import type { TranslationKey } from "@/lib/i18n";
import type { FirstRunGoal } from "@/lib/first-run";

export type InsightKind = "attention" | "coming_up" | "for_you" | "opportunity" | "discovery";

export type InsightAction =
  | { type: "care" }
  | { type: "review"; system: string | "all" }
  | { type: "money" }
  | { type: "assistant"; question: TranslationKey }
  | { type: "finances"; step: "paid_off" | "property_debt" | "overview" }
  /** rendered with the saved priority's own title, reason and button */
  | { type: "priority" };

export interface Insight {
  id: string;
  kind: InsightKind;
  title: TranslationKey | null;
  body: TranslationKey | null;
  cta: TranslationKey | null;
  /** raw values; the screen formats `money` names as currency and translates system keys */
  vars: Record<string, string | number>;
  money: string[];
  system?: string;
  systems?: string[];
  action: InsightAction;
}

export interface InsightInput {
  now?: Date;
  goals: readonly FirstRunGoal[];
  /** insight id → when its button was last used on this device */
  seen?: Record<string, number>;
  highFindings: number;
  systems: readonly { key: string; status: string; source: string; confirmed?: boolean }[];
  /** systems the homeowner answered "I don't know" for: never asked about again */
  declined?: readonly string[];
  savedPriority: { key: string } | null;
  money: {
    equityState: "known" | "paid_off" | "if_paid_off" | "unknown";
    debtRecord: "none_found" | "open" | "unreliable" | "missing";
    value: number | null;
    valueSource: "homeowner" | "records" | null;
    balance: number | null;
    rate: number | null;
    rateSource: "homeowner" | "records" | null;
    amortization: { principal: number; originationDate: string } | null;
  } | null;
  benchmarkRate: number | null;
  sale: { amount: number | null; date: string | null } | null;
  tax: { marketTotal: number | null; taxYear: number | null; taxAmount: number | null } | null;
}

/** An insight whose button was used rests this long so the next one can appear. */
export const INSIGHT_REST_DAYS = 7;

const make = (
  id: string,
  kind: InsightKind,
  action: InsightAction,
  text: { title: TranslationKey; body?: TranslationKey; cta: TranslationKey },
  extra: Partial<Pick<Insight, "vars" | "money" | "system" | "systems">> = {},
): Insight => ({
  id,
  kind,
  action,
  title: text.title,
  body: text.body ?? null,
  cta: text.cta,
  vars: extra.vars ?? {},
  money: extra.money ?? [],
  ...(extra.system ? { system: extra.system } : {}),
  ...(extra.systems ? { systems: extra.systems } : {}),
});

/** Every eligible insight, most important first. */
export function homeInsights(input: InsightInput): Insight[] {
  const { goals, money, systems } = input;
  const out: Insight[] = [];
  const wants = (...ids: FirstRunGoal[]) => ids.some((g) => goals.includes(g));

  // 1. Urgent inspection findings.
  if (input.highFindings > 0) {
    out.push(
      make("finding", "attention", { type: "care" }, {
        title: input.highFindings === 1 ? "insight.finding.title" : "insight.finding.title_many",
        body: "insight.finding.body",
        cta: "insight.finding.cta",
      }, { vars: { count: input.highFindings } }),
    );
  }

  // 2. Time-sensitive maintenance: only a system whose age is on record.
  const due = systems.find((s) => s.source !== "year_built" && (s.status === "overdue" || s.status === "due_soon"));
  if (due) {
    out.push(
      make(`system:${due.key}`, "coming_up", { type: "review", system: due.key }, {
        title: "insight.system.title",
        body: "insight.system.body",
        cta: "priority.cta.review_system",
      }, { system: due.key }),
    );
  }

  // Helpful confirmation: systems still dated only by the year the home was built.
  const declined = input.declined ?? [];
  const pending = systems.filter((s) => s.source !== "logged" && !s.confirmed && !declined.includes(s.key));
  const onRecord = systems.filter((s) => s.source !== "year_built").map((s) => s.key);
  const scoreReview: Insight | null =
    pending.length === 0
      ? null
      : onRecord.length > 0
        ? make("score", "for_you", { type: "review", system: "all" }, {
            title: "insight.score.title",
            body: "insight.score.body",
            cta: "insight.score.cta",
          }, { systems: pending.map((s) => s.key) })
        : make("systems", "for_you", { type: "review", system: "all" }, {
            title: "insight.score.title",
            body: "insight.score.body",
            cta: "insight.score.cta",
          }, { systems: pending.map((s) => s.key) });


  // 3. Saved priorities, then goals about the home itself.
  if (input.savedPriority) {
    out.push({ id: `priority:${input.savedPriority.key}`, kind: "for_you", title: null, body: null, cta: null, vars: {}, money: [], action: { type: "priority" } });
  }
  const homeGoal = wants("improve_home", "protect_investment", "stay_ahead_maintenance");
  if (scoreReview && homeGoal) out.push(scoreReview);

  // 4. Financial opportunities, from figures the Home screen already shows.
  const opportunities: Insight[] = [];
  if (money && money.value != null && (money.equityState === "if_paid_off" || money.equityState === "unknown")) {
    const noneFound = money.equityState === "if_paid_off";
    opportunities.push(
      make("equity", "opportunity", { type: "finances", step: noneFound ? "paid_off" : "property_debt" }, {
        title: "insight.equity.title",
        body: noneFound ? "insight.equity.body_none_found" : "insight.equity.body_unknown",
        cta: "insight.equity.cta",
      }),
    );
  }
  if (
    money?.rate != null &&
    money.equityState === "known" &&
    input.benchmarkRate != null &&
    money.rate <= input.benchmarkRate - 1 &&
    wants("build_wealth", "prepare_to_move", "buy_property", "explore_options")
  ) {
    const rental = make("rental", "opportunity", { type: "assistant", question: "priority.q.cashflow" }, {
      title: "insight.rental.title",
      body: money.rateSource === "homeowner" ? "insight.rental.body_own" : "insight.rental.body_records",
      cta: "insight.rental.cta",
    }, { vars: { rate: money.rate.toFixed(2) } });
    if (wants("build_wealth", "prepare_to_move", "buy_property")) opportunities.unshift(rental);
    else opportunities.push(rental);
  }
  out.push(...opportunities);

  // 5. Discoveries from the property's own records.
  const saleYear = input.sale?.date ? new Date(input.sale.date).getUTCFullYear() : NaN;
  const saleAmount = input.sale?.amount ?? null;
  // A nominal or portfolio transfer is not a purchase price.
  const realSale =
    saleAmount != null &&
    Number.isFinite(saleYear) &&
    saleAmount >= 20_000 &&
    (money?.value == null || (saleAmount >= money.value * 0.1 && saleAmount <= money.value * 3));
  if (realSale) {
    const county = input.tax?.marketTotal != null && input.tax.taxYear != null;
    const recordsValue = money?.value != null && money.valueSource === "records";
    if (county || recordsValue) {
      out.push(
        make("sale", "discovery", { type: "money" }, {
          title: "insight.sale.title",
          body: county ? "insight.sale.body_county" : "insight.sale.body_value",
          cta: "insight.sale.cta",
        }, {
          vars: {
            amount: saleAmount as number,
            year: saleYear,
            ...(county ? { market: input.tax!.marketTotal as number, taxYear: input.tax!.taxYear as number } : { value: money!.value as number }),
          },
          money: ["amount", "market", "value"],
        }),
      );
    }
  }
  const terms = money?.amortization ?? null;
  if (terms && money?.balance != null && terms.principal - money.balance >= 1_000) {
    out.push(
      make("paydown", "discovery", { type: "finances", step: "overview" }, {
        title: "insight.paydown.title",
        body: "insight.paydown.body",
        cta: "insight.paydown.cta",
      }, {
        vars: { paid: terms.principal - money.balance, principal: terms.principal, year: new Date(terms.originationDate).getUTCFullYear() },
        money: ["paid", "principal"],
      }),
    );
  }
  if (input.tax?.taxAmount != null && input.tax.taxAmount > 0 && input.tax.taxYear != null) {
    out.push(
      make("tax", "discovery", { type: "finances", step: "overview" }, {
        title: "insight.tax.title",
        body: "insight.tax.body",
        cta: "insight.tax.cta",
      }, {
        vars: { year: input.tax.taxYear, amount: Math.round(input.tax.taxAmount), monthly: Math.round(input.tax.taxAmount / 12) },
        money: ["amount", "monthly"],
      }),
    );
  }

  // 6. Helpful confirmations.
  if (scoreReview && !homeGoal) out.push(scoreReview);
  return out;
}

/**
 * The insight to show now. One whose button was used recently rests so the
 * next eligible one appears; anything needing attention never rests.
 */
export function pickInsight(input: InsightInput): Insight | null {
  const all = homeInsights(input);
  const now = (input.now ?? new Date()).getTime();
  const seen = input.seen ?? {};
  const resting = (i: Insight) =>
    i.kind !== "attention" && (seen[i.id] ?? 0) > now - INSIGHT_REST_DAYS * 86_400_000;
  const fresh = all.find((i) => !resting(i));
  if (fresh) return fresh;
  // Everything has been seen lately: start again with the one seen longest ago.
  return [...all].sort((a, b) => (seen[a.id] ?? 0) - (seen[b.id] ?? 0))[0] ?? null;
}

/** Device-only dismissal history belongs to this exact home; legacy account history is not reused. */
export function insightSeenKey(userId: string | null | undefined, address: string | null): string | null {
  if (!userId || !address) return null;
  const key = propertyKey([address]);
  return key.length >= 3 ? `sucasa.insight_seen.${userId}.${key}` : null;
}
