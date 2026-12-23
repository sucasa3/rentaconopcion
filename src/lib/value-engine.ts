/**
 * SuCasa Value Engine — one deterministic answer to "what is this home worth".
 *
 * Our property-data provider does not always return a packaged automated
 * valuation, but it does return assessor values, sale history and recorded
 * loan data. The engine builds independent value candidates from whatever came
 * back, cross-checks them, and returns a single estimate with a range, a
 * plain-English source line and a confidence level.
 *
 * Pure and side-effect free so it can be unit tested and backtested against
 * stored records.
 */

import {
  AGREEMENT_TOLERANCE,
  RECENT_SALE_MONTHS,
  annualDrift,
  assessmentRatio,
} from "@/lib/data/market-factors";
import { reconstructMortgageValue, type OpenLoanEstimate } from "@/lib/mortgage-position";

export type ValueCandidateKind =
  | "provider_avm"
  | "recent_sale"
  | "mortgage_implied"
  | "assessor"
  | "aged_sale";

export type ValueConfidence = "high" | "medium" | "low";

export interface ValueCandidate {
  kind: ValueCandidateKind;
  value: number;
  /** ranking weight, higher wins */
  weight: number;
  confidence: ValueConfidence;
  label: string;
  asOf: string | null;
  reason: string;
}

export interface ValueEngineInput {
  state?: string | null;
  avm?: {
    estimate?: number | null;
    low?: number | null;
    high?: number | null;
    confidence?: number | null;
    asOf?: string | null;
  } | null;
  tax?: {
    marketTotal?: number | null;
    assessedTotal?: number | null;
    taxYear?: number | null;
  } | null;
  sales?: {
    lastSalePrice?: number | null;
    lastSaleDate?: string | null;
  } | null;
  mortgage?: {
    openLienCount?: number | null;
    totalOpenLienBalance?: number | null;
    /** CURRENT open balance; the only balance a value may be implied from */
    currentBalance?: number | null;
    /** original/historical loan amount — never used for implied value */
    loanAmount?: number | null;
    ltv?: number | null;
    ltvSource?: "valuation" | null;
    liens?: OpenLoanEstimate[] | null;
  } | null;
  /** legacy pre-computed equity block, used only as a last resort */
  equity?: { estimatedValue?: number | null } | null;
  now?: Date;
}

export interface ValueEngineResult {
  value: number | null;
  low: number | null;
  high: number | null;
  kind: ValueCandidateKind | null;
  label: string | null;
  asOf: string | null;
  confidence: ValueConfidence | null;
  reason: string;
  /** stable machine label of the method used, for audit + admin views */
  methodology: string;
  /** every candidate we could build, strongest first — for audit + admin views */
  candidates: ValueCandidate[];
  /** true when two independent candidates landed within tolerance */
  corroborated: boolean;
}

function pos(n: number | null | undefined): number | null {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;
}

function monthsSince(date: string | null | undefined, now: Date): number | null {
  if (!date) return null;
  const t = new Date(date).getTime();
  if (!Number.isFinite(t)) return null;
  const months = (now.getTime() - t) / (365.25 / 12 * 24 * 3600 * 1000);
  return months < 0 ? 0 : months;
}

function drift(amount: number, months: number, state: string | null | undefined): number {
  const annual = annualDrift(state);
  return amount * Math.pow(1 + annual, months / 12);
}


export function buildValueCandidates(input: ValueEngineInput): ValueCandidate[] {
  const now = input.now ?? new Date();
  const state = input.state ?? null;
  const out: ValueCandidate[] = [];

  // 1. Provider AVM, when we actually get one.
  const avm = pos(input.avm?.estimate);
  if (avm != null) {
    const conf = input.avm?.confidence ?? null;
    const stale = (monthsSince(input.avm?.asOf, now) ?? 0) > 12;
    out.push({
      kind: "provider_avm",
      value: avm,
      weight: stale ? 70 : 100,
      confidence: stale || (conf != null && conf < 50) ? "medium" : "high",
      label: "Automated estimate",
      asOf: input.avm?.asOf ?? null,
      reason: stale
        ? "Automated estimate, but the as-of date is over a year old."
        : "Automated valuation from public-record data.",
    });
  }

  // 2. Recent sale — the market's own answer.
  const salePrice = pos(input.sales?.lastSalePrice);
  const saleMonths = monthsSince(input.sales?.lastSaleDate, now);
  if (salePrice != null && saleMonths != null && saleMonths <= RECENT_SALE_MONTHS) {
    out.push({
      kind: "recent_sale",
      value: Math.round(drift(salePrice, saleMonths, state)),
      weight: 95,
      confidence: "high",
      label: "Based on the recent sale price",
      asOf: input.sales?.lastSaleDate ?? null,
      reason: `Sold ${Math.round(saleMonths)} month(s) ago for $${salePrice.toLocaleString()}, adjusted for the market since.`,
    });
  }

  // 3. Reconstruct the valuation only from matched balances and ratios.
  const currentBalance = pos(input.mortgage?.totalOpenLienBalance);
  const implied = input.mortgage ? reconstructMortgageValue(input.mortgage) : null;
  if (implied && currentBalance != null) {
    const loanBased = implied.source !== "valuation";
    out.push({
      kind: "mortgage_implied",
      value: implied.value,
      weight: loanBased ? 90 : 96,
      confidence: loanBased ? "medium" : "high",
      label: "Estimated from recorded loan data",
      asOf: null,
      reason: implied.source === "single_loan"
        ? "Estimated from one loan’s current estimated balance and recorded loan-to-value ratio. The ratio may reflect an earlier valuation."
        : implied.source === "matched_loans"
          ? "Individual loan balances and loan-to-value ratios imply a consistent estimate. This is not an appraisal."
          : `Current recorded loan balance of ${Math.round(currentBalance).toLocaleString()} at a reported ${(implied.fraction * 100).toFixed(1)}% loan-to-value.`,
    });
  }

  // 4. Assessor market value, grossed up by the state assessment ratio.
  const assessor = pos(input.tax?.marketTotal) ?? pos(input.tax?.assessedTotal);
  if (assessor != null) {
    const ratio = assessmentRatio(state);
    const year = input.tax?.taxYear ?? null;
    out.push({
      kind: "assessor",
      value: Math.round(assessor / ratio),
      weight: 60,
      confidence: "medium",
      label: year
        ? `Based on county assessor records (${year})`
        : "Based on county assessor records",
      asOf: year ? String(year) : null,
      reason: `Assessor value of $${Math.round(assessor).toLocaleString()} adjusted for how ${state ?? "this state"} assesses property.`,
    });
  }

  // 5. Older sale aged forward — weak on its own, useful as a cross-check.
  if (salePrice != null && saleMonths != null && saleMonths > RECENT_SALE_MONTHS) {
    out.push({
      kind: "aged_sale",
      value: Math.round(drift(salePrice, saleMonths, state)),
      weight: 40,
      confidence: "low",
      label: "Estimated from the last sale price",
      asOf: input.sales?.lastSaleDate ?? null,
      reason: `Last sold ${(saleMonths / 12).toFixed(1)} years ago for $${salePrice.toLocaleString()}, grown at the local market rate.`,
    });
  }

  return out.sort((a, b) => b.weight - a.weight);
}


const METHODOLOGY: Record<ValueCandidateKind, string> = {
  provider_avm: "provider_avm",
  recent_sale: "recent_sale_drift_adjusted",
  mortgage_implied: "lien_balance_over_reported_ltv",
  assessor: "assessor_value_state_ratio_adjusted",
  aged_sale: "last_sale_drift_adjusted",
};

const CONF_ORDER: Record<ValueConfidence, number> = { low: 0, medium: 1, high: 2 };

function raise(c: ValueConfidence): ValueConfidence {
  return c === "low" ? "medium" : "high";
}

export function estimateHomeValue(input: ValueEngineInput): ValueEngineResult {
  const candidates = buildValueCandidates(input);

  if (candidates.length === 0) {
    const legacy = pos(input.equity?.estimatedValue);
    if (legacy != null) {
      return {
        value: legacy,
        low: Math.round(legacy * 0.85),
        high: Math.round(legacy * 1.15),
        kind: "assessor",
        label: "Based on public records",
        asOf: null,
        confidence: "low",
        reason: "Carried from an earlier public-record lookup.",
        methodology: "legacy_public_record",
        candidates: [],
        corroborated: false,
      };
    }
    return {
      value: null,
      low: null,
      high: null,
      kind: null,
      label: null,
      asOf: null,
      confidence: null,
      reason: "Not enough public record data yet to estimate a value.",
      methodology: "none",
      candidates: [],
      corroborated: false,
    };
  }

  const primary = candidates[0];
  const others = candidates.slice(1);

  // Does an independent candidate agree with the primary?
  const agreeing = others.filter(
    (c) => !(primary.kind === "provider_avm" && c.kind === "mortgage_implied") &&
      Math.abs(c.value - primary.value) / primary.value <= AGREEMENT_TOLERANCE,
  );
  const corroborated = agreeing.length > 0;

  // Blend lightly with any agreeing candidate; keep the primary dominant.
  let value = primary.value;
  // Other values can confirm or downgrade the reconstruction, never change the quotient.
  if (corroborated && primary.kind !== "mortgage_implied") {
    const weights = [primary, ...agreeing];
    const total = weights.reduce((s, c) => s + c.weight, 0);
    value = Math.round(weights.reduce((s, c) => s + c.value * c.weight, 0) / total);
  }

  let confidence = primary.confidence;
  if (corroborated && CONF_ORDER[confidence] < 2) confidence = raise(confidence);

  // Range: tight when corroborated, wide when candidates disagree.
  const spread = corroborated ? 0.06 : others.length > 0 ? 0.15 : 0.12;
  const disagreeing = others.filter((c) => Math.abs(c.value - primary.value) / primary.value > AGREEMENT_TOLERANCE);
  const pool = [value, ...(disagreeing.length > 0 ? disagreeing.map((c) => c.value) : [])];
  const low = Math.round(Math.min(value * (1 - spread), ...pool.map((v) => Math.min(v, value))));
  const high = Math.round(Math.max(value * (1 + spread), ...pool.map((v) => Math.max(v, value))));

  // A strong independent signal far from the primary means the record
  // disagrees with itself (e.g. a $105k recent sale against a $313k
  // loan-implied value). The estimate stays visible, but drops to
  // review-only confidence, which suppresses equity and offer claims on
  // every downstream surface.
  const wideDisagreement = disagreeing.some(
    (c) => Math.abs(c.value - primary.value) / primary.value > WIDE_DISAGREEMENT_PCT,
  );
  if (wideDisagreement) confidence = "low";

  const reason = wideDisagreement
    ? `${primary.reason} Other public-record signals point to a very different value, so treat this as a rough estimate only.`
    : corroborated
      ? `${primary.reason} Cross-checked against ${agreeing.map((c) => c.label.toLowerCase()).join(" and ")}.`
      : disagreeing.length > 0
        ? `${primary.reason} Other public-record signals differ, so the range is wider.`
        : primary.reason;

  return {
    value,
    low,
    high,
    kind: primary.kind,
    label: primary.label,
    asOf: primary.asOf,
    confidence,
    reason,
    methodology: METHODOLOGY[primary.kind],
    candidates,
    corroborated,
  };
}

/**
 * How far an independent candidate may sit from the primary before the whole
 * estimate is treated as unreliable. 25%: normal method spread (assessor vs
 * sale vs AVM) stays inside it; a genuinely contradictory record does not.
 */
export const WIDE_DISAGREEMENT_PCT = 0.25;

/** Money-side features (equity offers, cash-out) require a trustworthy number. */
export function isOfferGrade(result: ValueEngineResult): boolean {
  return result.value != null && (result.confidence === "high" || result.confidence === "medium");
}
