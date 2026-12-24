import type { TimelineItem } from "@/lib/maintenance-rules";
import { findingLevel } from "@/lib/finding-urgency";
import type { ZoneStatus } from "@/lib/home-hero-data";

export type ScoreBand = "excellent" | "good" | "attention" | "risk";

export type ScoreBreakdown = {
  key: "components" | "findings" | "records";
  label: string;
  earned: number;
  max: number;
  detail: string;
};

export type HomeScoreResult = {
  score: number;
  band: ScoreBand;
  bandLabel: string;
  summary: string;
  breakdown: ScoreBreakdown[];
  topActions: string[];
  zones: { roof: ZoneStatus; hvac: ZoneStatus; waterHeater: ZoneStatus; electrical: ZoneStatus };
  itemsNeedingAttention: number;
  /** Counts behind the breakdown, so screens can word it in the viewer's language. */
  explain: {
    tracked: number;
    overdue: number;
    dueSoon: number;
    toConfirm: number;
    /** True when a system aged only from the build year would lower the score if assumed original. */
    assumedPenalty: boolean;
    /** Scored systems whose age is on record (logged, confirmed or permitted). */
    known: number;
    findings: number;
    high: number;
    medium: number;
    hasAddress: boolean;
    hasDocuments: boolean;
    hasLogs: boolean;
  };
};

export type FindingLike = {
  system?: string | null;
  urgency?: string | null;
  recommended_action?: string | null;
};

export type HomeScoreInput = {
  timeline: TimelineItem[];
  findings?: FindingLike[];
  hasDocuments?: boolean;
  hasAddress?: boolean;
  hasLogs?: boolean;
  /**
   * How a system dated only by the year the home was built is scored.
   * "penalize" (default, professional views): as if original.
   * "neutral" (homeowner views): never worse than "age unknown", because a
   * build year alone is not evidence that equipment is original or failing.
   */
  assumedAges?: "penalize" | "neutral";
};

/** Credit for a primary system whose age is unknown: neither healthy nor failing. */
export const UNKNOWN_AGE_CREDIT = 0.75;

const COMPONENTS_MAX = 60;
const FINDINGS_MAX = 25;
const RECORDS_MAX = 15;
const FLOOR = 15;
/** Systems whose assumed age can hold the score back; the others join once on record. */
export const PRIMARY_SYSTEMS = ["roof", "hvac", "water_heater", "electrical"];

export const BAND_LABEL: Record<ScoreBand, string> = {
  excellent: "Excellent",
  good: "Good",
  attention: "Needs attention",
  risk: "At risk",
};

export function bandFor(score: number): ScoreBand {
  if (score >= 85) return "excellent";
  if (score >= 70) return "good";
  if (score >= 50) return "attention";
  return "risk";
}

/** Per-component credit: full credit while healthy, decaying past end of life. */
function componentCredit(item: TimelineItem): number {
  if (item.yearsLeft > 2) return 1;
  if (item.yearsLeft >= 0) return 0.75; // due soon
  const yearsOver = Math.abs(item.yearsLeft);
  // Overdue: 0.5 at just-past, dropping to 0 by 10 years overdue.
  return Math.max(0, 0.5 - yearsOver * 0.05);
}

function statusZone(item: TimelineItem | undefined): ZoneStatus {
  if (!item) return "good";
  if (item.status === "overdue") return "urgent";
  if (item.status === "due_soon") return "watch";
  return "good";
}

export function computeHomeScore(input: HomeScoreInput): HomeScoreResult {
  const { timeline, findings = [], hasDocuments, hasAddress, hasLogs } = input;
  const neutral = input.assumedAges === "neutral";

  // 1. Component condition
  // Wording only: an age taken from the build year is "to confirm", never an overdue claim.
  const known = (i: TimelineItem) => i.source !== "year_built";
  // Windows and siding count only once their installation is on record: an unknown
  // secondary system neither lowers nor raises the score. The four primary systems always count.
  const scored = timeline.filter((i) => PRIMARY_SYSTEMS.includes(i.key) || known(i));
  const tracked = scored.length;
  // A young home still earns full credit: its systems cannot be older than it is.
  const credit = (i: TimelineItem) =>
    neutral && !known(i) ? Math.max(componentCredit(i), UNKNOWN_AGE_CREDIT) : componentCredit(i);
  const creditSum = scored.reduce((sum, i) => sum + credit(i), 0);
  const componentsEarned = tracked > 0 ? Math.round((creditSum / tracked) * COMPONENTS_MAX) : COMPONENTS_MAX;
  const overdue = scored.filter((i) => i.status === "overdue");
  const dueSoon = scored.filter((i) => i.status === "due_soon");
  const overdueKnown = overdue.filter(known);
  const dueSoonKnown = dueSoon.filter(known);
  const toConfirm = scored.length - scored.filter(known).length;

  // 2. Inspection findings
  const high = findings.filter((f) => findingLevel(f.urgency) === "high").length;
  const medium = findings.filter((f) => findingLevel(f.urgency) === "medium").length;
  const findingsPenalty = Math.min(FINDINGS_MAX, high * 6 + medium * 2);
  const findingsEarned = FINDINGS_MAX - findingsPenalty;

  // 3. Record completeness
  let recordsEarned = 0;
  if (hasAddress) recordsEarned += 5;
  if (hasDocuments) recordsEarned += 5;
  if (hasLogs) recordsEarned += 5;

  const raw = componentsEarned + findingsEarned + recordsEarned;
  const score = Math.max(FLOOR, Math.min(100, Math.round(raw)));
  const band = bandFor(score);

  const topActions: string[] = [];
  if (overdueKnown.length > 0) {
    topActions.push(`Address ${overdueKnown[0]!.label.toLowerCase()} — past its expected life`);
  }
  if (high > 0) {
    topActions.push(`Resolve ${high} high-urgency inspection ${high === 1 ? "finding" : "findings"}`);
  }
  if (dueSoonKnown.length > 0 && topActions.length < 2) {
    topActions.push(`Plan ahead for ${dueSoonKnown[0]!.label.toLowerCase()} in the next couple of years`);
  }
  if (!hasDocuments && topActions.length < 2) {
    topActions.push("Upload your inspection report so we can score real condition, not estimates");
  }
  if (!hasLogs && topActions.length < 2) {
    topActions.push("Mark a system as done to replace our estimate with your real service date");
  }
  if (topActions.length === 0) topActions.push("Nothing urgent — keep your records up to date");

  const itemsNeedingAttention = overdue.length + dueSoon.length;

  return {
    score,
    band,
    bandLabel: BAND_LABEL[band],
    summary:
      itemsNeedingAttention > 0
        ? `${BAND_LABEL[band]} · ${itemsNeedingAttention} item${itemsNeedingAttention === 1 ? "" : "s"} due`
        : `${BAND_LABEL[band]} · nothing due`,
    breakdown: [
      {
        key: "components",
        label: "System condition",
        earned: componentsEarned,
        max: COMPONENTS_MAX,
        detail:
          (overdueKnown.length > 0 || dueSoonKnown.length > 0
            ? `${overdueKnown.length} overdue, ${dueSoonKnown.length} due soon from confirmed records`
            : "No confirmed system is past its expected life") +
          (toConfirm > 0 ? ` · ${toConfirm} of ${tracked} with age not confirmed` : ""),
      },
      {
        key: "findings",
        label: "Inspection findings",
        earned: findingsEarned,
        max: FINDINGS_MAX,
        detail:
          findings.length > 0
            ? `${high} high, ${medium} medium urgency open`
            : "No inspection report on file",
      },
      {
        key: "records",
        label: "Record completeness",
        earned: recordsEarned,
        max: RECORDS_MAX,
        detail: [
          hasAddress ? "address on file" : "address missing",
          hasDocuments ? "documents uploaded" : "no documents",
          hasLogs ? "service history logged" : "no service history",
        ].join(", "),
      },
    ],
    topActions: topActions.slice(0, 2),
    zones: {
      roof: statusZone(timeline.find((i) => i.key === "roof")),
      hvac: statusZone(timeline.find((i) => i.key === "hvac")),
      waterHeater: statusZone(timeline.find((i) => i.key === "water_heater")),
      electrical: statusZone(timeline.find((i) => i.key === "electrical")),
    },
    itemsNeedingAttention,
    explain: {
      tracked,
      overdue: overdueKnown.length,
      dueSoon: dueSoonKnown.length,
      toConfirm,
      assumedPenalty: scored.some((i) => !known(i) && componentCredit(i) < 1),
      known: scored.filter(known).length,
      findings: findings.length,
      high,
      medium,
      hasAddress: !!hasAddress,
      hasDocuments: !!hasDocuments,
      hasLogs: !!hasLogs,
    },
  };
}
