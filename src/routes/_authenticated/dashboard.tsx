import { useEffect, useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Check,
  ChevronRight,
  CircleHelp,
  FileText,
  History,
  House,
  Snowflake,
  Droplets,
  Zap,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { HomeownerShell } from "@/components/homeowner-shell";
import { HomeHero } from "@/components/home-hero/HomeHero";
import { ProgressRing, RingNumber } from "@/components/progress-ring";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { getHomePlanCloud } from "@/lib/home-plan.functions";
import { type HomeHeroView } from "@/lib/home-hero-data";
import { useHomeRecord } from "@/hooks/use-home-record";
import { HomeownerFirstRun } from "@/components/homeowner-first-run";
import { HomeFinancesDialog, type FinancesStep } from "@/components/home-finances-dialog";
import { insightSeenKey, pickInsight, type Insight } from "@/lib/home-insight";
import { useHomeownerGoals } from "@/hooks/use-homeowner-goals";

import { CompleteAddressCard } from "@/components/complete-address-card";
import { useValueSnapshot } from "@/hooks/use-value-snapshot";
import { useLogOnMount } from "@/hooks/use-activity-log";
import { buildHomePlan, planCounts, visibleItems, type PlanItem } from "@/lib/home-plan";
import { documentChecklist } from "@/lib/document-checklist";
import { priorityAction } from "@/lib/priority-prompts";
import { maintenanceHealth, type MaintenanceHealth } from "@/lib/maintenance-health";

import { getMyComponentServiceLog } from "@/lib/home-maintenance.functions";
import { listInspectionFindings } from "@/lib/inspection.functions";
import { listHomeDocuments } from "@/lib/home-documents.functions";
import { useHomeIntel } from "@/hooks/use-home-intel";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { SystemReviewCard } from "@/components/system-review-card";
import { getMySystemUnknowns } from "@/lib/system-unknowns.functions";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { HomeScoreResult } from "@/lib/home-score";
import { completedServiceCount, type TimelineItem } from "@/lib/maintenance-rules";

export const Route = createFileRoute("/_authenticated/dashboard")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Your Home Today — SuCasa" },
      {
        name: "description",
        content:
          "What is happening with your home: value, equity, care plan, documents and history, in one place.",
      },
      { property: "og:title", content: "Your Home Today — SuCasa" },
      {
        property: "og:description",
        content:
          "What is happening with your home: value, equity, care plan, documents and history, in one place.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Dashboard,
});

type SystemView = { key: string; status: TimelineItem["status"]; source: TimelineItem["source"]; installedYear: number; confirmed: boolean };
type Money = NonNullable<ReturnType<typeof useHomeIntel>["intel"]>["money"];
type Priority = { key: string; title: string; why: string; selected: boolean; to?: "/money" | "/documents" | "/assistant"; topic?: string };

function Dashboard() {
  useLogOnMount("value_viewed");
  const { t } = useLanguage();

  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [profileAddr, setProfileAddr] = useState<string | null>(null);
  const [firstName, setFirstName] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) {
        setUserId(null);
        return;
      }
      setUserId(u.user.id);
      const { data: p } = await supabase
        .from("profiles")
        .select("full_name, address, city, state, zip, phone")
        .eq("id", u.user.id)
        .maybeSingle();
      if (p?.address) {
        setProfileAddr([p.address, p.city, p.state, p.zip].filter(Boolean).join(", "));
      }
      const first = (p?.full_name ?? "").trim().split(/\s+/)[0];
      if (first) setFirstName(first);
    })();
  }, []);

  const { intel: okIntel, raw: rawIntel, isPending: intelLoading, isError: intelFailed, refetch: retryIntel } = useHomeIntel();
  // One snapshot for value, equity and the homeowner's own figures (shared with SuCasa AI).
  const money = okIntel?.money ?? null;
  const [financesStep, setFinancesStep] = useState<FinancesStep | null>(null);

  // Insights whose button was used rest for a week on this device, so the next one appears.
  const [seen, setSeen] = useState<Record<string, number>>({});
  const { goals: savedGoals } = useHomeownerGoals(userId);
  const seenKey = insightSeenKey(userId, profileAddr);
  const [loadedSeenKey, setLoadedSeenKey] = useState<string | null>(null);
  useEffect(() => {
    setLoadedSeenKey(seenKey);
    if (!seenKey) { setSeen({}); return; }
    try {
      const stored = JSON.parse(window.localStorage.getItem(seenKey) ?? "{}") as Record<string, number>;
      setSeen(stored && typeof stored === "object" ? stored : {});
    } catch {
      setSeen({});
    }
  }, [seenKey]);
  const markSeen = (id: string) => {
    const next = { ...seen, [id]: Date.now() };
    setSeen(next);
    try {
      if (seenKey) window.localStorage.setItem(seenKey, JSON.stringify(next));
    } catch {
      /* storage unavailable: rests for this visit only */
    }
  };

  // ONE evaluation of the home record drives the score and every summary below.
  const { record, report, isLoading: recordLoading } = useHomeRecord(profileAddr);
  const homeScore = report?.score ?? null;
  const timeline = record?.physical.timeline ?? [];

  // Builds the value history the Home History page charts over time.
  // Records estimate only: a homeowner's own estimate is never stored as a recorded value.
  useValueSnapshot(money?.recordsValue ?? null, okIntel?.address ?? profileAddr);

  // Supporting reads (same query keys as the sections, so nothing is fetched twice).
  const fetchLog = useServerFn(getMyComponentServiceLog);
  const fetchFindings = useServerFn(listInspectionFindings);
  const fetchDocs = useServerFn(listHomeDocuments);
  const { data: serviceLog } = useQuery({
    queryKey: ["component-service-log"],
    queryFn: () => fetchLog(undefined),
    staleTime: 60_000,
  });
  const { data: findings } = useQuery({
    queryKey: ["inspection-findings"],
    queryFn: () => fetchFindings({ data: {} }),
    staleTime: 5 * 60_000,
  });
  const { data: docs } = useQuery({
    queryKey: ["home-documents"],
    queryFn: () => fetchDocs(undefined),
    staleTime: 5 * 60_000,
  });

  // The forward-looking half: one plan drives this hero, /home-care and the
  // assistant's grounding.
  // The homeowner's own saved priorities lead (same cached read as Care and the first run).
  const fetchCloud = useServerFn(getHomePlanCloud);
  const { data: cloud } = useQuery({
    queryKey: ["home-plan-cloud"],
    queryFn: () => fetchCloud(undefined),
    staleTime: 60_000,
    enabled: !!userId,
  });

  const fetchUnknowns = useServerFn(getMySystemUnknowns);
  const { data: unknowns } = useQuery({
    queryKey: ["system-unknowns"],
    queryFn: () => fetchUnknowns(),
    staleTime: 60_000,
    enabled: !!userId,
  });
  // The optional system review opens here on Home, where the question appears.
  const [review, setReview] = useState<string | null>(null);

  const homePlan = record ? buildHomePlan(record, new Date(), serviceLog ?? []) : null;
  const planSummary = homePlan ? planCounts(homePlan, cloud?.state ?? {}) : null;

  const heroData: HomeHeroView = {
    address: okIntel?.address || profileAddr || null,
    value: money?.value ?? null,
    equity: money?.equity ?? null,
    equityPct: money?.equityPct ?? null,
    roi: null,
    homeScore: homeScore?.score ?? null,
    zones: homeScore?.zones ?? null,
  };
  const docList = docs ?? [];
  const findingList = findings ?? [];
  const needsAddress =
    rawIntel &&
    !rawIntel.ok &&
    (rawIntel.error === "incomplete_address" || rawIntel.error === "No address on profile");
  const topPlanItem = planSummary?.top ?? null;

  const systems: SystemView[] = timeline
    .filter((item) => ["roof", "hvac", "water_heater", "electrical"].includes(item.key))
    .map((item) => ({ key: item.key, status: item.status, source: item.source, installedYear: item.installedYear, confirmed: item.confirmed === true }));
  // An age taken only from the year the home was built is still waiting on the homeowner.
  const pendingSystems = systems.filter((item) => item.source === "year_built").length;
  // Not asked again once the homeowner has answered "I don't know" for a system.
  const declined = unknowns ?? [];
  const preliminary = homeScore != null && (pendingSystems > 0 || systems.length === 0);
  // A number needs some evidence behind it: a system on record or an inspection. With
  // neither (and an older home), the badge invites a review instead of guessing.
  const needsConfirmation =
    homeScore != null && homeScore.explain.assumedPenalty && homeScore.explain.known === 0 && homeScore.explain.findings === 0;

  // Ring shares come only from figures already on this screen; unknown stays null (never 0).
  // Maintenance: obligations that have come due, credited from the checklist or the service history.
  const maintenance = cloud && serviceLog && timeline.length > 0
    ? maintenanceHealth({ serviceLog, timeline, state: cloud.state })
    : null;
  const systemsShare = systems.length > 0 ? (systems.length - pendingSystems) / systems.length : null;
  const equityShare = heroData.value != null && heroData.equity != null ? heroData.equityPct : null;

  const savedPriority = (cloud?.selectedKeys ?? [])
    .filter((key) => !cloud?.state[key])
    // A priority saved earlier only because a system's age was unknown is not a task.
    .filter((key) => !timeline.some((item) => item.source === "year_built" && `component:${item.key}` === key))
    // Nor is routine care with no date on record: it stays an optional suggestion in Care.
    .filter((key) => !homePlan?.suggestions.some((item) => item.key === key))
    .map((key) => cloud?.items.find((item) => item.key === key))
    .find((item) => !!item);
  const priority: Priority | null = savedPriority
    ? {
        key: savedPriority.key,
        title: savedPriority.title,
        why: savedPriority.why,
        selected: true,
        ...(savedPriority.actionPath ? { to: savedPriority.actionPath } : {}),
        ...(savedPriority.actionTopic ? { topic: savedPriority.actionTopic } : {}),
      }
    : topPlanItem
      ? { key: topPlanItem.key, title: topPlanItem.title, why: topPlanItem.why, selected: false }
      : null;

  // Documents: one credit per applicable category that has a saved document.
  const documents = docs
    ? documentChecklist(docs, money?.equityState === "paid_off" ? { mortgageApplies: false } : {})
    : null;
  // Home Care lists real upcoming maintenance, never the recommendation shown above.
  const visible = homePlan ? visibleItems(homePlan, cloud?.state ?? {}) : null;
  const goals = savedGoals.goals;
  const insight = pickInsight({
    goals,
    seen: loadedSeenKey === seenKey ? seen : {},
    highFindings: homeScore?.explain.high ?? 0,
    systems,
    declined,
    savedPriority: priority?.selected ? { key: priority.key } : null,
    money,
    benchmarkRate: okIntel?.benchmark?.ratePct ?? null,
    sale: okIntel?.sales?.lastSale ? { amount: okIntel.sales.lastSale.amount ?? null, date: okIntel.sales.lastSale.date ?? null } : null,
    tax: okIntel?.tax ?? null,
  });

  const upcoming = visible
    ? [...visible.next90Days, ...visible.next12Months]
        .filter((item) => item.source !== "review" && item.key !== priority?.key)
        .slice(0, 3)
    : [];

  return (
    <HomeownerShell premium>
      <main className="px-3 pb-24 pt-3 sm:px-6 sm:py-7">
        <div className="mx-auto max-w-5xl space-y-3 sm:space-y-6">
          <HomeHero
            data={heroData}
            facts={record ? { beds: record.property.beds, baths: record.property.baths, sqft: record.property.sqft } : null}
            badge={<ScoreBadge reviewComplete={systems.length > 0 && systems.every((system) => system.confirmed || declined.includes(system.key))} score={homeScore} preliminary={preliminary} needsConfirmation={needsConfirmation} systems={systems} onReview={setReview} />}
          />
          {needsAddress ? <CompleteAddressCard compact /> : null}

          <AskBar />

          <FinancialSnapshot money={money} loading={intelLoading} onOpen={setFinancesStep} />
          {intelFailed ? (
            <p role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
              {t("dash.money.failed")}
              <button type="button" onClick={() => void retryIntel()} className="font-semibold text-primary underline-offset-4 hover:underline">{t("dash.money.retry")}</button>
            </p>
          ) : null}

          {okIntel && !intelLoading && !intelFailed && (
            <PropertyDiscovery intel={okIntel} />
          )}

          <HomeHealth
            equityShare={equityShare}
            maintenance={maintenance}
            systemsShare={systemsShare}
            systemsKnown={systems.length - pendingSystems}
            systemsTotal={systems.length}
            documentsShare={documents ? documents.share : null}
            onReview={setReview}
          />

          <RecommendedNext insight={insight} priority={priority} onUse={markSeen} onFinances={setFinancesStep} onReview={setReview} />

          {review && <SystemReviewCard key={review} start={review} onClose={() => setReview(null)} />}

          {/* Offers the quick start until onboarding is completed, then renders nothing. */}
          <HomeownerFirstRun
            userId={userId}
            firstName={firstName}
            record={record}
            recordLoading={recordLoading}
            serviceLog={serviceLog ?? []}
          />

          <SystemTiles systems={systems} onReview={setReview} />

          <CareCard
            upcoming={upcoming}
            documentCount={docList.length}
            historyCount={completedServiceCount(serviceLog)}
          />
        </div>
      </main>
      <HomeFinancesDialog step={financesStep} onClose={() => setFinancesStep(null)} />
    </HomeownerShell>
  );
}

type ScoreProps = { reviewComplete?: boolean; score: HomeScoreResult | null; preliminary: boolean; needsConfirmation: boolean; systems: SystemView[]; onReview: (system: string) => void };

/** The existing score explanation, opened by whichever ring is passed in. The engine is untouched. */
function ScoreDialog({ score, preliminary, needsConfirmation, reviewComplete, systems, onReview, children }: ScoreProps & { children: ReactNode }) {
  const { t } = useLanguage();
  // What is already on record leads; the rest are invitations, not warnings.
  const ordered = [...systems].sort((a, b) => Number(a.source === "year_built") - Number(b.source === "year_built"));
  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-md" closeLabel={t("biz.common.close")}>
        <DialogHeader><DialogTitle>{t("dash.score.dialog_title")}</DialogTitle></DialogHeader>
        {needsConfirmation && (
          <div>
            <p className="text-lg font-bold text-sucasa-navy">{t("dash.score.needs_confirmation")}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t(reviewComplete ? "qw.reviewed_body" : "dash.score.confirm_explain")}</p>
          </div>
        )}
        {preliminary && !needsConfirmation && (
          <p className="text-sm font-semibold leading-relaxed text-sucasa-navy" data-testid="score-could-change">{t("dash.score.could_change")}</p>
        )}
        {(preliminary || needsConfirmation) && ordered.length > 0 && (
          <ul className="divide-y divide-border rounded-xl border border-border" data-testid="score-systems">
            {ordered.map((system) => (
              <li key={system.key} className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 font-semibold text-sucasa-navy">{t(`care.system.${system.key}` as TranslationKey)}</span>
                {system.source === "year_built" ? (
                  <DialogClose asChild>
                    <button type="button" onClick={() => onReview(system.key)} className="min-h-9 shrink-0 font-semibold text-sucasa-orange">{t("dash.score.sys_review")}</button>
                  </DialogClose>
                ) : (
                  <span className="shrink-0 text-muted-foreground">
                    {t(system.source === "logged" && !system.confirmed ? "dash.score.sys_replaced" : "dash.score.sys_installed", { year: system.installedYear })}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm leading-relaxed text-muted-foreground">{t("dash.score.dialog_body")}</p>
        <div className="rounded-lg bg-secondary p-3 text-sm">{t("dash.score.dialog_missing")}</div>
        {score && (
          <ul className="space-y-3">
            {score.breakdown.map((item) => (
              <li key={item.key} className="flex gap-3 text-sm">
                <span className="font-semibold tabular-nums">{needsConfirmation && item.key === "components" ? "—" : `${item.earned}/${item.max}`}</span>
                <span><strong>{t(`dash.score.b.${item.key}` as TranslationKey)}</strong><span className="block text-muted-foreground">{scoreDetail(item.key, score.explain, t)}</span></span>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Animated score ring on the photo. A score waiting on confirmation keeps the circle with a neutral ring and a prompt. */
function ScoreBadge(props: ScoreProps) {
  const { t, language } = useLanguage();
  const { score, preliminary, needsConfirmation } = props;
  const known = score != null && !needsConfirmation;
  return (
    <ScoreDialog {...props}>
      <button
        type="button"
        aria-label={t("dash.score.open")}
        className="flex flex-col items-end gap-1.5 rounded-3xl transition active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="block rounded-full bg-card p-1 shadow-elevated">
          <ProgressRing value={known ? score.score / 100 : null} stroke={8} className="w-[72px] text-ring-score sm:w-24">
            <span className="text-center leading-none">
              <span className={`block text-[22px] font-bold tabular-nums sm:text-3xl ${known ? "text-fin-value" : "text-sucasa-navy"}`} data-testid="score-badge-number">
                {known ? <RingNumber value={score.score} /> : <CircleHelp className="mx-auto h-6 w-6" aria-hidden />}
              </span>
              <span className="mx-auto mt-0.5 block max-w-[46px] text-balance text-[8px] font-semibold leading-[1.1] text-muted-foreground sm:max-w-[64px] sm:text-[10px]" data-testid="score-badge-caption">{t("dash.score.label")}</span>
            </span>
          </ProgressRing>
        </span>
        {(needsConfirmation || preliminary) && (
          <span className="max-w-[160px] rounded-full bg-card px-2.5 py-1 text-center text-[10px] font-bold leading-tight text-sucasa-navy shadow-soft" data-testid="score-badge-label">
            {needsConfirmation ? (language === "es" ? "Faltan datos para calcularlo" : "More evidence needed") : t("dash.score.preliminary")}
          </span>
        )}
      </button>
    </ScoreDialog>
  );
}

/** Slim entry to the existing assistant, which already answers from this home's records and saved goals. */
function AskBar() {
  const { t } = useLanguage();
  return (
    <Link
      to="/assistant"
      search={{ topic: undefined }}
      aria-label={`SuCasa AI — ${t("dash.ask.placeholder")}`}
      className="flex h-14 items-center gap-2.5 rounded-full border-2 border-ai-bar-accent bg-ai-bar-surface px-4 shadow-soft transition hover:shadow-elevated focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Sparkles className="h-[18px] w-[18px] shrink-0 stroke-[2.25] text-ai-bar-accent" />
      <span className="shrink-0 text-sm font-bold text-sucasa-navy">SuCasa AI</span>
      <span className="h-5 w-px shrink-0 bg-border" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{t("dash.ask.placeholder")}</span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

/** Score explanation wording, built from the same counts the score used. */
function scoreDetail(
  key: "components" | "findings" | "records",
  e: HomeScoreResult["explain"],
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string,
): string {
  if (key === "components") {
    const main = e.overdue + e.dueSoon > 0
      ? t("dash.score.d.due", { overdue: e.overdue, soon: e.dueSoon })
      : t("dash.score.d.none_due");
    return e.toConfirm > 0 ? `${main} · ${t("dash.score.d.to_confirm", { count: e.toConfirm, total: e.tracked })}` : main;
  }
  if (key === "findings") {
    return e.findings > 0 ? t("dash.score.d.findings", { high: e.high, medium: e.medium }) : t("dash.score.d.no_report");
  }
  return [
    t(e.hasAddress ? "dash.score.d.addr_yes" : "dash.score.d.addr_no"),
    t(e.hasDocuments ? "dash.score.d.docs_yes" : "dash.score.d.docs_no"),
    t(e.hasLogs ? "dash.score.d.logs_yes" : "dash.score.d.logs_no"),
  ].join(", ");
}

/** Value and equity side by side. Each half opens its explanation; a missing figure is an invitation, never zero. */
/** Records still arriving: a quiet placeholder, never a prompt to type a figure. */
function LoadingFigure({ label }: { label: string }) {
  return (
    <span className="mt-2 block h-7 w-24 animate-pulse rounded-lg bg-secondary motion-reduce:animate-none" data-testid="figure-loading">
      <span className="sr-only">{label}</span>
    </span>
  );
}

function FinancialSnapshot({ money, loading, onOpen }: { money: Money | null; loading: boolean; onOpen: (step: FinancesStep) => void }) {
  const { t, language } = useLanguage();
  const fmt = (n: number | null) =>
    n == null
      ? "—"
      : new Intl.NumberFormat(language === "es" ? "es-US" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
  const figure = "mt-1 truncate text-[clamp(1.375rem,6.4vw,1.875rem)] font-bold leading-tight tabular-nums sm:text-4xl";
  // Spanish labels run longer: they wrap to two lines on phones instead of being cut off.
  const label = `text-[10px] font-bold uppercase leading-tight tracking-wide text-muted-foreground sm:text-xs ${language === "es" ? "" : "truncate"}`;
  const note = "mt-0.5 truncate text-xs text-muted-foreground sm:text-sm";
  const half = "min-w-0 px-4 py-3 text-left transition focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:p-6";
  const state = money?.equityState ?? "unknown";
  const value = money?.value ?? null;
  return (
    <div
      className="grid grid-cols-2 divide-x divide-fin-card-border rounded-3xl border border-fin-card-border bg-card shadow-soft"
      data-testid="financial-snapshot"
    >
      <button type="button" className={`${half} rounded-l-3xl`} aria-label={t("dash.money.open_value")} onClick={() => onOpen(value == null ? "home_value" : "overview")}>
        <p className={label}>{t(money?.valueSource === "homeowner" ? "dash.money.your_estimate" : "dash.money.value")}</p>
        {loading ? (
          <LoadingFigure label={t("dash.money.loading")} />
        ) : value == null ? (
          <p className="mt-1.5 text-sm font-bold leading-tight text-sucasa-orange sm:text-base">{t("dash.money.add_value")}</p>
        ) : (
          <p className={`${figure} text-fin-value`}>{fmt(value)}</p>
        )}
      </button>
      <button
        type="button"
        className={`${half} rounded-r-3xl`}
        aria-label={t("dash.money.open_equity")}
        data-testid="equity-half"
        data-equity-state={state}
        onClick={() => onOpen(state === "if_paid_off" ? "paid_off" : state === "unknown" ? (value == null ? "home_value" : "property_debt") : "overview")}
      >
        <p className={label}>{t(state === "if_paid_off" ? "dash.money.equity_if_paid_off" : "dash.money.equity")}</p>
        {loading ? (
          <LoadingFigure label={t("dash.money.loading")} />
        ) : state === "unknown" ? (
          <p className="mt-1.5 text-sm font-bold leading-tight text-sucasa-orange sm:text-base">{t("dash.money.calculate")}</p>
        ) : (
          <>
            <p className={`${figure} text-fin-equity`}>{fmt(state === "if_paid_off" ? (money?.conditionalEquity ?? null) : (money?.equity ?? null))}</p>
            <p className={note}>
              {state === "if_paid_off"
                ? t("dash.money.confirm_paid_off")
                : money?.equityPct != null
                  ? t("dash.money.equity_pct", { pct: Math.round(money.equityPct * 100) })
                  : ""}
            </p>
          </>
        )}
      </button>
    </div>
  );
}

/** One recommendation or discovery at a time, fixed wording from data already loaded — no model call. */
function RecommendedNext({
  insight,
  priority,
  onUse,
  onFinances,
  onReview,
}: { insight: Insight | null; priority: Priority | null; onUse: (id: string) => void; onFinances: (step: FinancesStep) => void; onReview: (system: string) => void }) {
  const { t, language } = useLanguage();
  const button = "h-auto min-h-11 w-full whitespace-normal rounded-full bg-sucasa-orange px-3 py-2 text-center text-sm font-semibold leading-tight text-sucasa-orange-foreground shadow-soft hover:bg-sucasa-orange/90 sm:w-auto sm:min-w-56";
  const fmt = (n: number) =>
    new Intl.NumberFormat(language === "es" ? "es-US" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
  const systemName = (key: string) => t(`care.system.${key}` as TranslationKey).toLowerCase();

  const used = () => {
    if (insight && insight.kind !== "attention") onUse(insight.id);
  };
  let kind: Insight["kind"] = "for_you";
  let title: string;
  let body: string;
  let action: ReactNode;

  if (insight && insight.action.type !== "priority") {
    const vars: Record<string, string | number> = { ...insight.vars };
    for (const name of insight.money) {
      const raw = vars[name];
      if (typeof raw === "number") vars[name] = fmt(raw);
    }
    if (insight.system) vars["system"] = systemName(insight.system);
    if (insight.systems) vars["systems"] = insight.systems.map(systemName).join(t("insight.and"));
    kind = insight.kind;
    title = insight.title ? t(insight.title, vars) : "";
    body = insight.body ? t(insight.body, vars) : "";
    const label = insight.cta ? t(insight.cta, vars) : "";
    const a = insight.action;
    action =
      a.type === "finances" ? (
        <Button className={button} onClick={() => { used(); onFinances(a.step); }}>{label}</Button>
      ) : a.type === "review" ? (
        // Answered here on Home: confirming information is not a maintenance task.
        <Button className={button} onClick={() => { used(); onReview(a.system); }}>{label}</Button>
      ) : (
        <Button asChild className={button}>
          {a.type === "assistant" ? (
            <Link to="/assistant" search={{ topic: t(a.question) }} onClick={used}>{label}</Link>
          ) : a.type === "money" ? (
            <Link to="/money" onClick={used}>{label}</Link>
          ) : (
            <Link to="/home-care" onClick={used}>{label}</Link>
          )}
        </Button>
      );
  } else if (insight && priority) {
    // The homeowner's saved priority, with wording specific to it.
    const pa = priority.selected ? priorityAction(priority.key, priority.to) : null;
    const label = pa ? t(pa.label, pa.system ? { system: systemName(pa.system) } : undefined) : null;
    title = priority.title;
    body = priority.why;
    action = (
      <Button asChild className={button}>
        {priority.to === "/assistant" ? (
          <Link to="/assistant" search={{ topic: pa?.question ? t(pa.question) : (priority.topic ?? priority.title) }} onClick={used}>{label ?? t("care.priorities.continue")}</Link>
        ) : priority.to ? (
          <Link to={priority.to} onClick={used}>{label ?? t("fr.plan.open_action")}</Link>
        ) : (
          <Link to="/home-care" hash="priorities" onClick={used}>{label ?? t("dash.ai.open_priority")}</Link>
        )}
      </Button>
    );
  } else {
    // Nothing else to say: the next item from the home's plan, or an all-clear.
    kind = priority ? "coming_up" : "for_you";
    title = priority ? priority.title : t("dash.next.clear_title");
    body = priority ? priority.why : t("dash.ai.clear_body");
    action = (
      <Button asChild className={button}>
        <Link to="/home-care">{priority ? t("dash.ai.open_priority") : t("dash.ai.see_care")}</Link>
      </Button>
    );
  }

  return (
    <section className="relative overflow-hidden rounded-3xl bg-card p-4 pl-5 shadow-soft sm:p-6 sm:pl-7" data-testid="recommended-next" data-insight={insight?.id ?? "none"}>
      <span className="absolute inset-y-0 left-0 w-1.5 bg-sucasa-orange" aria-hidden />
      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-sucasa-orange sm:text-xs" data-testid="insight-kind">
        <Sparkles className="h-3.5 w-3.5 shrink-0 stroke-[2.25]" aria-hidden /> {t(`dash.next.kind.${kind}` as TranslationKey)}
      </p>
      <h2 className="mt-1 text-lg font-bold leading-snug text-sucasa-navy sm:text-xl">{title}</h2>
      {body && <p className={`mt-1 text-sm leading-relaxed text-muted-foreground ${insight?.id === "score" || insight?.id === "systems" ? "" : "line-clamp-3"}`}>{body}</p>}
      <div className="mt-3">{action}</div>
    </section>
  );
}

/** A gentle, dismissible nudge to the existing system review. "Maybe later" hides it for a week on this device. */
/** Four rings, each from a figure already on this screen; an unknown one keeps its neutral track and a dash. */
function HomeHealth({
  equityShare,
  maintenance,
  systemsShare,
  systemsKnown,
  systemsTotal,
  documentsShare,
  onReview,
}: { equityShare: number | null; maintenance: MaintenanceHealth | null; systemsShare: number | null; systemsKnown: number; systemsTotal: number; documentsShare: number | null; onReview: (system: string) => void }) {
  const { t } = useLanguage();
  const tile = "flex min-w-0 flex-col items-center gap-1.5 rounded-2xl py-1 transition active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
  const number = "text-lg font-bold tabular-nums text-sucasa-navy min-[400px]:text-xl sm:text-2xl";
  const name = "text-center text-[11px] font-semibold leading-tight text-sucasa-navy sm:text-sm";
  const ring = "w-full max-w-[72px] sm:max-w-24";
  const percent = (share: number | null) => (share == null ? "—" : <RingNumber value={Math.round(share * 100)} suffix="%" />);
  // A percentage only when obligations have come due; otherwise the neutral track.
  const maintenanceShare = maintenance?.kind === "share" ? maintenance.share : null;
  return (
    <section className="min-w-0" data-testid="home-health">
      <div className="flex min-h-9 items-center justify-between gap-3 px-1">
        <h2 className="text-lg font-bold text-sucasa-navy sm:text-xl">{t("dash.health.title")}</h2>
        <Link to="/home-care" className="flex min-h-9 items-center gap-0.5 text-sm font-semibold text-sucasa-orange">
          {t("dash.health.view_all")} <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
      <div className="grid grid-cols-4 gap-2 sm:gap-4">
        <Link to="/money" aria-label={t("dash.money.open")} className={tile}>
          <ProgressRing value={equityShare} className={`${ring} text-ring-equity`}>
            <span className={number}>{percent(equityShare)}</span>
          </ProgressRing>
          <span className={name}>{t("dash.health.ring.equity")}</span>
        </Link>
        <Link to="/home-care" aria-label={t("dash.health.ring.maintenance_open")} className={tile}>
          <ProgressRing value={maintenanceShare} delay={120} className={`${ring} text-ring-maintenance`}>
            <span className={number} data-testid="maintenance-ring-value">
              {maintenance?.kind === "up_to_date" ? <Check className="h-6 w-6 text-muted-foreground" aria-hidden /> : percent(maintenanceShare)}
            </span>
          </ProgressRing>
          <span className={name}>
            {t("dash.health.ring.maintenance")}
            {maintenance && maintenance.kind !== "share" && (
              <span className="block font-normal text-muted-foreground" data-testid="maintenance-ring-note">
                {t(maintenance.kind === "up_to_date" ? "dash.health.ring.up_to_date" : "dash.health.ring.needs_review")}
              </span>
            )}
          </span>
        </Link>
        <button type="button" onClick={() => onReview("all")} aria-label={t("dash.ai.review")} className={tile}>
          <ProgressRing value={systemsShare} delay={240} className={`${ring} text-ring-systems`}>
            <span className={number}>{percent(systemsShare)}</span>
          </ProgressRing>
          {/* How much is on record, not how the systems are doing. */}
          <span className={name}>
            {t("dash.health.ring.systems")}
            {systemsShare != null && (
              <span className="block font-normal text-muted-foreground" data-testid="systems-ring-note">
                {t("dash.health.ring.systems_note", { known: systemsKnown, total: systemsTotal })}
              </span>
            )}
          </span>
        </button>
        <Link to="/documents" aria-label={t("dash.health.ring.documents_open")} className={tile} data-testid="documents-ring">
          <ProgressRing value={documentsShare} delay={360} className={`${ring} text-ring-documents`}>
            <span className={number}>{percent(documentsShare)}</span>
          </ProgressRing>
          <span className={name}>{t("dash.health.ring.documents")}</span>
        </Link>
      </div>
    </section>
  );
}

/** Read-only first impression: use the existing enrichment response, never another lookup.
 * No account-scoped service history or assumed installation dates are used here.
 */
function PropertyDiscovery({ intel }: { intel: NonNullable<ReturnType<typeof useHomeIntel>["intel"]> }) {
  const { language } = useLanguage();
  const es = language === "es";
  const year = intel.detail?.yearBuilt;
  const sale = intel.sales?.lastSale;
  const permits = intel.permits?.events ?? [];
  const locale = es ? "es-US" : "en-US";
  const money = (value: number) => new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
  const facts: { label: string; value: string }[] = [];
  if (typeof year === "number" && Number.isFinite(year) && year > 0 && year <= new Date().getFullYear()) {
    facts.push({ label: es ? "Año de construcción registrado" : "Recorded year built", value: String(year) });
  }
  if (typeof sale?.amount === "number" && Number.isFinite(sale.amount) && sale.amount > 0) {
    facts.push({ label: es ? "Última venta registrada" : "Last recorded sale", value: money(sale.amount) });
  }
  if (permits.length > 0) {
    facts.push({ label: es ? "Permisos encontrados" : "Permit records found", value: String(permits.length) });
  }
  return (
    <section className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5" data-testid="property-discovery">
      <h2 className="text-lg font-bold text-sucasa-navy">{es ? "Lo que descubrimos sobre tu casa" : "What we discovered about your home"}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{es ? "Datos disponibles de los registros de la propiedad. Pueden estar incompletos." : "Available property records. They may be incomplete."}</p>
      {facts.length > 0 ? (
        <dl className="mt-3 grid grid-cols-2 gap-3">
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0 rounded-xl bg-secondary p-3">
              <dt className="text-xs text-muted-foreground">{fact.label}</dt>
              <dd className="mt-1 break-words font-bold text-sucasa-navy">{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">{es ? "No encontramos más detalles en los registros disponibles por ahora." : "No additional details were found in the available records yet."}</p>
      )}
      <div className="mt-4 border-t border-border pt-3">
        <h3 className="font-semibold text-sucasa-navy">{es ? "Protege tu casa y tu bolsillo" : "Protect your home and your budget"}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{es ? "Ideas preventivas, no problemas detectados ni tareas vencidas." : "Preventive ideas, not detected problems or overdue tasks."}</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li>{es ? "Si tienes un sistema de climatización con filtro, revisa su estado para mantener un buen flujo de aire." : "If your HVAC system uses a filter, check its condition to maintain good airflow."}</li>
          <li>{es ? "Si tienes canaletas, revisa que el agua se aleje de los cimientos." : "If you have gutters, check that water drains away from the foundation."}</li>
        </ul>
        <Link to="/home-care" className="mt-3 inline-flex min-h-9 items-center text-sm font-semibold text-sucasa-orange">
          {es ? "Explora el cuidado de tu casa" : "Explore your home care"} <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}

/** The four key systems; each tile opens the existing review for that system. */
function SystemTiles({ systems, onReview }: { systems: SystemView[]; onReview: (system: string) => void }) {
  const { t } = useLanguage();
  return (
    <section className="min-w-0">
      <h2 className="px-1 pb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground sm:text-sm">{t("dash.systems.title")}</h2>
      {systems.length ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {systems.map((system) => {
              const label = t(`care.system.${system.key}` as TranslationKey);
              // An age estimated from the build year is a question, not a warning.
              const estimated = system.source === "year_built";
              const tone = estimated
                ? { text: "text-status-nurture", dot: "bg-status-nurture", label: t("dash.health.confirm_age") }
                : system.status === "overdue"
                  ? { text: "text-status-risk", dot: "bg-status-risk", label: t("dash.health.may_due") }
                  : system.status === "due_soon"
                    ? { text: "text-status-attention", dot: "bg-status-attention", label: t("dash.health.soon") }
                    : { text: "text-status-positive", dot: "bg-status-positive", label: t("dash.health.good") };
              return (
                <button
                  key={system.key}
                  type="button"
                  onClick={() => onReview(system.key)}
                  aria-label={t("dash.health.open", { label })}
                  className="block w-full min-w-0 text-left rounded-2xl bg-card p-2.5 shadow-soft transition hover:shadow-elevated sm:p-3.5 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="grid h-6 w-6 place-items-center rounded-lg bg-secondary text-sucasa-navy sm:h-9 sm:w-9 sm:rounded-xl">{systemIcon(system.key)}</span>
                  <p className="mt-1.5 truncate text-sm font-semibold text-sucasa-navy sm:mt-2.5">{label}</p>
                  <p className={`mt-0.5 flex items-center gap-1.5 text-xs font-semibold sm:mt-1 ${tone.text}`}>
                    <span className={`h-2 w-2 shrink-0 rounded-full ${tone.dot}`} aria-hidden />
                    <span className="truncate">{tone.label}</span>
                  </p>
                  <p className="mt-1 hidden text-xs text-muted-foreground sm:block">
                    {t(system.source === "logged" ? "dash.health.src_logged" : system.source === "permit" ? "dash.health.src_permit" : "dash.health.src_estimate")}
                  </p>
                </button>
              );
            })}
          </div>
      ) : (
        <div className="flex items-center gap-2.5 rounded-2xl bg-card p-4 shadow-soft">
          <CircleHelp className="h-4 w-4 shrink-0 text-muted-foreground" />
          <p className="text-sm leading-snug text-muted-foreground">{t("dash.health.empty")}</p>
        </div>
      )}
    </section>
  );
}

function CareCard({ upcoming, documentCount, historyCount }: { upcoming: PlanItem[]; documentCount: number; historyCount: number }) {
  const { t } = useLanguage();
  const tab = "h-9 rounded-lg px-1 shadow-none data-[state=active]:bg-sucasa-orange data-[state=active]:text-sucasa-orange-foreground data-[state=active]:shadow-soft";
  return (
    <section className="rounded-3xl bg-card p-4 shadow-soft sm:p-6">
      <h2 className="text-lg font-bold text-sucasa-navy sm:text-xl">{t("dash.care.title")}</h2>
      <Tabs defaultValue="todo" className="mt-2">
        <TabsList className="grid h-11 w-full grid-cols-3 rounded-xl bg-secondary p-1">
          <TabsTrigger value="todo" className={tab}>{t("dash.care.todo")}</TabsTrigger>
          <TabsTrigger value="documents" className={tab}>{t("dash.care.documents")}</TabsTrigger>
          <TabsTrigger value="history" className={tab}>{t("dash.care.history")}</TabsTrigger>
        </TabsList>
        <TabsContent value="todo" className="mt-3">
          {upcoming.length ? (
            <ul className="space-y-2" data-testid="care-upcoming">
              {upcoming.map((item) => (
                <li key={item.key}>
                  <Link to="/home-care" className="flex min-h-11 items-center gap-3 rounded-2xl bg-secondary px-3.5 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block text-sm font-semibold text-sucasa-navy">{item.title}</span>
                      <span className="block text-xs text-muted-foreground">{t(item.horizon === "next90Days" ? "dash.care.due_90" : "dash.care.due_12")}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Link to="/home-care" className="flex min-h-11 items-center gap-3 rounded-2xl bg-secondary px-3.5 py-3 text-sm text-muted-foreground">
              <ShieldCheck className="h-4 w-4 shrink-0 text-status-nurture" /><span className="flex-1">{t("dash.care.none")}</span><ChevronRight className="h-4 w-4 shrink-0" />
            </Link>
          )}
        </TabsContent>
        <TabsContent value="documents" className="mt-3">
          <PreviewRow icon={<FileText className="h-4 w-4" />} title={documentCount === 1 ? t("dash.care.docs_one") : t("dash.care.docs_many", { count: documentCount })} detail={t("dash.care.docs_sub")} to="/documents" />
        </TabsContent>
        <TabsContent value="history" className="mt-3">
          <PreviewRow icon={<History className="h-4 w-4" />} title={historyCount === 1 ? t("dash.care.history_one") : t("dash.care.history_many", { count: historyCount })} detail={t("dash.care.history_sub")} to="/timeline" />
        </TabsContent>
      </Tabs>
    </section>
  );
}

function PreviewRow({ icon, title, detail, to }: { icon: ReactNode; title: string; detail: string; to: "/documents" | "/timeline" }) {
  return (
    <Link to={to} className="flex min-h-11 items-center gap-3 rounded-2xl bg-secondary px-3.5 py-3">
      <span className="shrink-0 text-sucasa-orange">{icon}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-sucasa-navy">{title}</span><span className="block truncate text-xs text-muted-foreground">{detail}</span></span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

function systemIcon(key: string) {
  const className = "h-4 w-4";
  if (key === "roof") return <House className={className} />;
  if (key === "hvac") return <Snowflake className={className} />;
  if (key === "water_heater") return <Droplets className={className} />;
  return <Zap className={className} />;
}
