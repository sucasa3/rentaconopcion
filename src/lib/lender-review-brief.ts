/**
 * Homeowner Review Brief — facts, deterministic text and guarded generation.
 *
 * Pure: the model call is injected, so the guard can be exercised without any
 * network or paid generation. Generated text is accepted only when it passes
 * both the compliance language check and the evidence check; otherwise the
 * deterministic brief, built from the same facts, is returned.
 */
import {
  checkClaimSupport,
  checkLenderLanguage,
  COMPLIANCE_NOTES,
  LENDER_LANGUAGE_RULES,
  type ClaimSupport,
} from "@/lib/lender-access";
import { toDollars, type Cents } from "@/lib/money";
import { REVIEW_BRIEF_VERSION } from "@/lib/review-brief-format";

export interface BriefPerson {
  name: string;
  address: string | null;
  estimatedValueCents: Cents | null;
  valueSource: "property_record" | "loan_estimate";
  valueConfidence: "high" | "medium" | "low" | null;
  estimatedBalanceCents: Cents | null;
  estimatedEquityCents: Cents | null;
  estimatedLtvPct: number | null;
  equityWithheldReason: string | null;
  loanAgeYears: number | null;
  tenureYears: number | null;
  purchaseDateOnRecord: string | null;
  engagementLine: string | null;
  askedToConnect: boolean;
  channels: unknown;
  reviews: {
    type: string;
    label: string;
    blurb: string;
    action: string;
    reasonCodes: string[];
    sourceFields: string[];
    why: string[];
  }[];
}

export const BRIEF_SECTIONS = `Return markdown with exactly these sections:
## Why now
## Data-backed signals
## Conversation opportunities
## Questions to ask
## Suggested outreach
(include a short call opener, a text opener and an email version)
## Next best action`;

export function briefSupport(person: BriefPerson): ClaimSupport {
  return {
    // No earlier value or equity figure is saved for any home yet.
    historicalComparison: false,
    ownershipKnown: person.tenureYears != null,
    equityKnown: person.estimatedEquityCents != null,
  };
}

/** The only facts the generator sees. Unknown stays null; estimates are labelled. */
export function buildBriefFacts(person: BriefPerson) {
  return {
    homeowner: person.name,
    property: person.address,
    estimated_value_usd: toDollars(person.estimatedValueCents),
    estimated_value_basis:
      person.estimatedValueCents == null
        ? null
        : person.valueSource === "property_record"
          ? "Modeled estimate from public records, not an appraisal. Any regional price trend inside it is an assumption, not observed appreciation of this home."
          : "Rough estimate derived from the uploaded loan amount, not an appraisal.",
    estimated_value_confidence: person.valueConfidence,
    estimated_mortgage_balance_usd: toDollars(person.estimatedBalanceCents),
    estimated_mortgage_balance_basis:
      person.estimatedBalanceCents == null
        ? null
        : "Amortized estimate from the loan terms on file, not a payoff figure or servicer balance.",
    estimated_equity_usd: toDollars(person.estimatedEquityCents),
    estimated_ltv_pct: person.estimatedLtvPct,
    equity_withheld_reason: person.equityWithheldReason,
    mortgage_age_years: person.loanAgeYears,
    ownership_years: person.tenureYears,
    ownership_basis: person.tenureYears != null ? "Recorded purchase date in the property record." : null,
    recorded_purchase_date: person.purchaseDateOnRecord,
    historical_comparison: null,
    engagement_signal: person.engagementLine,
    asked_to_connect: person.askedToConnect,
    reviews: person.reviews.map((r) => ({
      type: r.type,
      label: r.label,
      reason_codes: r.reasonCodes,
      source_fields: r.sourceFields,
      why: r.why,
    })),
    contact_channels_permitted: person.channels,
  };
}

const usd = (cents: Cents | null) => {
  const d = toDollars(cents);
  return d == null ? null : `$${d.toLocaleString("en-US")}`;
};

/** Deterministic brief: only facts on file, each labelled for what it is. */
export function deterministicBrief(person: BriefPerson): string {
  const top = person.reviews[0];
  const signals: string[] = [];
  const value = usd(person.estimatedValueCents);
  if (value)
    signals.push(
      `Estimated home value ${value} (modeled estimate, not an appraisal${
        person.valueConfidence === "low" ? "; low confidence" : ""
      }).`,
    );
  const balance = usd(person.estimatedBalanceCents);
  if (balance)
    signals.push(`Estimated mortgage balance ${balance} (amortized estimate, not a payoff figure).`);
  const equity = usd(person.estimatedEquityCents);
  if (equity)
    signals.push(
      `Current estimated equity ${equity}${
        person.estimatedLtvPct != null ? ` (estimated loan-to-value ${person.estimatedLtvPct}%)` : ""
      }.`,
    );
  else if (person.equityWithheldReason) signals.push(`Equity is not shown: ${person.equityWithheldReason}`);
  if (person.loanAgeYears != null)
    signals.push(`The mortgage on file is about ${person.loanAgeYears} years old.`);
  if (person.tenureYears != null)
    signals.push(`Owned for about ${person.tenureYears} years, based on the recorded purchase date.`);
  for (const r of person.reviews) for (const w of r.why) if (!signals.includes(w)) signals.push(w);

  return [
    "## Why now",
    top?.why?.[0] ??
      "No specific change is on file for this home. This is a routine relationship check-in.",
    "",
    "## Data-backed signals",
    ...(signals.length ? signals.map((s) => `- ${s}`) : ["- No property figures are on file yet."]),
    "",
    "## Conversation opportunities",
    ...(person.reviews.length
      ? person.reviews.map((r) => `- ${r.label}: ${r.blurb}`)
      : ["- A no-pressure check-in on their plans for the home."]),
    "",
    "## Questions to ask",
    "- Have your plans for the home shifted at all?",
    "- Are there larger projects you're considering?",
    "- Would it be helpful to walk through your current mortgage together?",
    "",
    "## Next best action",
    `- ${top?.action ?? "Send a short check-in and ask about their plans"}`,
  ].join("\n");
}

export interface BriefResult {
  brief: string;
  ai: boolean;
  version: number;
  rejectedAttempts: number;
  complianceNotes: readonly string[];
}

export type BriefGenerator = (messages: { role: string; content: string }[]) => Promise<string | null>;

/**
 * Generate with up to three attempts. Every draft is checked for prohibited
 * lending language and for claims the saved evidence does not support. A
 * failing draft is rewritten, never trimmed; after three failures the
 * deterministic brief is used.
 */
export async function generateReviewBrief(
  person: BriefPerson,
  generate: BriefGenerator | null,
  onRejected?: (attempt: number, violations: { code: string; excerpt: string }[]) => Promise<void> | void,
): Promise<BriefResult> {
  const base = { version: REVIEW_BRIEF_VERSION, complianceNotes: COMPLIANCE_NOTES };
  const fallback = deterministicBrief(person);
  if (!generate) return { ...base, brief: fallback, ai: false, rejectedAttempts: 0 };

  const facts = buildBriefFacts(person);
  const support = briefSupport(person);
  const log: string[] = [];

  for (let attempt = 1; attempt <= 3; attempt++) {
    const retryNote =
      attempt === 1
        ? ""
        : `\n\nYour previous draft was rejected for these problems: ${log.join(
            "; ",
          )}. Rewrite the whole brief so none of them appear, and do not simply delete the words — rewrite the claim.`;
    const text = await generate([
      {
        role: "system",
        content: `You help a mortgage professional prepare a helpful, non-salesy relationship check-in with an existing homeowner relationship. ${LENDER_LANGUAGE_RULES}`,
      },
      {
        role: "user",
        content: `Write a Homeowner Review Brief using ONLY these facts.\n${BRIEF_SECTIONS}${retryNote}\n\nFACTS:\n${JSON.stringify(facts, null, 2)}`,
      },
    ]);
    if (!text) break;
    const violations = [
      ...checkLenderLanguage(text).violations,
      ...checkClaimSupport(text, support).violations,
    ];
    if (!violations.length) return { ...base, brief: text, ai: true, rejectedAttempts: log.length };
    log.push(...violations.map((v) => `${v.code} (${v.why})`));
    await onRejected?.(attempt, violations);
  }
  return { ...base, brief: fallback, ai: false, rejectedAttempts: log.length };
}
