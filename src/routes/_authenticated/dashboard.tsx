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
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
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

type SystemView = { key: string; status: TimelineItem["status"]; source: TimelineItem["source"] };
type Priority = { key: string; title: string; why: string; selected: boolean; to?: "/money" | "/documents" | "/assistant"; topic?: string };

function Dashboard() {
  useLogOnMount("value_viewed");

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

  const { intel: okIntel, raw: rawIntel } = useHomeIntel();

  // ONE evaluation of the home record drives the score and every summary below.
  const { record, report, isLoading: recordLoading } = useHomeRecord(profileAddr);
  const homeScore = report?.score ?? null;
  const timeline = record?.physical.timeline ?? [];

  // Builds the value history the Home History page charts over time.
  useValueSnapshot(okIntel?.value.value ?? null, okIntel?.address ?? profileAddr);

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

  const homePlan = record ? buildHomePlan(record, new Date(), serviceLog ?? []) : null;
  const planSummary = homePlan ? planCounts(homePlan, cloud?.state ?? {}) : null;

  const heroData: HomeHeroView = {
    address: okIntel?.address || profileAddr || null,
    value: okIntel?.value.value ?? null,
    equity: okIntel?.equity?.equityDollars ?? null,
    equityPct: okIntel?.equity?.equityPct ?? null,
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
    .map((item) => ({ key: item.key, status: item.status, source: item.source }));
  // An age taken only from the year the home was built is still waiting on the homeowner.
  const pendingSystems = systems.filter((item) => item.source === "year_built").length;
  const preliminary = homeScore != null && (pendingSystems > 0 || systems.length === 0);
  // Assumed ages are pulling the number down: show "Needs confirmation" instead of the number.
  const needsConfirmation = homeScore?.explain.assumedPenalty === true;

  // Ring shares come only from figures already on this screen; unknown stays null (never 0).
  // Maintenance: obligations that have come due, credited from the checklist or the service history.
  const maintenance = cloud && serviceLog && timeline.length > 0
    ? maintenanceHealth({ serviceLog, timeline, state: cloud.state })
    : null;
  const systemsShare = systems.length > 0 ? (systems.length - pendingSystems) / systems.length : null;
  const equityShare = heroData.value != null && heroData.equity != null ? heroData.equityPct : null;

  const savedPriority = (cloud?.selectedKeys ?? [])
    .filter((key) => !cloud?.state[key])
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
    ? documentChecklist(docs, okIntel?.equity?.noMortgageOnRecord ? { mortgageApplies: false } : {})
    : null;
  // Home Care lists real upcoming maintenance, never the recommendation shown above.
  const visible = homePlan ? visibleItems(homePlan, cloud?.state ?? {}) : null;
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
            badge={<ScoreBadge score={homeScore} preliminary={preliminary} needsConfirmation={needsConfirmation} />}
          />
          {needsAddress ? <CompleteAddressCard compact /> : null}

          <AskBar />

          <FinancialSnapshot value={heroData.value} equity={heroData.equity} equityPct={heroData.equityPct} />

          <HomeHealth
            equityShare={equityShare}
            maintenance={maintenance}
            systemsShare={systemsShare}
            documentsShare={documents ? documents.share : null}
          />

          <RecommendedNext pendingSystems={pendingSystems} priority={priority} />

          {/* The recommendation is already asking for the review when no priority is saved. */}
          {pendingSystems > 0 && priority?.selected && userId ? <SystemsNotice userId={userId} /> : null}

          {/* Offers the quick start until onboarding is completed, then renders nothing. */}
          <HomeownerFirstRun
            userId={userId}
            firstName={firstName}
            record={record}
            recordLoading={recordLoading}
            serviceLog={serviceLog ?? []}
          />

          <SystemTiles systems={systems} />

          <CareCard
            upcoming={upcoming}
            documentCount={docList.length}
            historyCount={completedServiceCount(serviceLog)}
          />
        </div>
      </main>
    </HomeownerShell>
  );
}

type ScoreProps = { score: HomeScoreResult | null; preliminary: boolean; needsConfirmation: boolean };

/** The existing score explanation, opened by whichever ring is passed in. The engine is untouched. */
function ScoreDialog({ score, preliminary, needsConfirmation, children }: ScoreProps & { children: ReactNode }) {
  const { t } = useLanguage();
  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-md" closeLabel={t("biz.common.close")}>
        <DialogHeader><DialogTitle>{t("dash.score.dialog_title")}</DialogTitle></DialogHeader>
        {needsConfirmation && (
          <div>
            <p className="text-lg font-bold text-sucasa-navy">{t("dash.score.needs_confirmation")}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t("dash.score.confirm_explain")}</p>
          </div>
        )}
        <p className="text-sm leading-relaxed text-muted-foreground">{t("dash.score.dialog_body")}</p>
        <div className="rounded-lg bg-secondary p-3 text-sm">{t("dash.score.dialog_missing")}</div>
        {preliminary && !needsConfirmation && <p className="text-sm text-muted-foreground">{t("dash.score.dialog_preliminary")}</p>}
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
  const { t } = useLanguage();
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
          <ProgressRing value={known ? score.score / 100 : null} stroke={8} className="w-[72px] text-growth sm:w-24">
            <span className="text-center leading-none">
              <span className={`block text-2xl font-bold tabular-nums sm:text-3xl ${known ? "text-fin-equity" : "text-sucasa-navy"}`} data-testid="score-badge-number">
                {known ? <RingNumber value={score.score} /> : "—"}
              </span>
              <span className="mt-0.5 block text-[8px] font-semibold text-muted-foreground sm:text-[10px]">{t("dash.score.label")}</span>
            </span>
          </ProgressRing>
        </span>
        {(needsConfirmation || preliminary) && (
          <span className="rounded-full bg-card px-2.5 py-1 text-[10px] font-bold text-sucasa-navy shadow-soft" data-testid="score-badge-label">
            {needsConfirmation ? t("dash.score.needs_confirmation") : t("dash.score.preliminary")}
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

/** Same figures the hero always showed, now large. Unknown stays a dash, never zero. */
function FinancialSnapshot({ value, equity, equityPct }: { value: number | null; equity: number | null; equityPct: number | null }) {
  const { t, language } = useLanguage();
  const money = (n: number | null) =>
    n == null
      ? "—"
      : new Intl.NumberFormat(language === "es" ? "es-US" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
  const figure = "mt-1 truncate text-[clamp(1.375rem,6.4vw,1.875rem)] font-bold leading-tight tabular-nums sm:text-4xl";
  const label = "text-[10px] font-bold uppercase tracking-wide text-muted-foreground sm:text-xs";
  const note = "mt-0.5 truncate text-xs text-muted-foreground sm:text-sm";
  return (
    <Link
      to="/money"
      aria-label={t("dash.money.open")}
      className="grid grid-cols-2 divide-x divide-fin-card-border rounded-3xl border border-fin-card-border bg-card shadow-soft transition hover:shadow-elevated focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="min-w-0 px-4 py-3 sm:p-6">
        <p className={label}>{t("dash.money.value")}</p>
        <p className={`${figure} text-fin-value`}>{money(value)}</p>
        {value == null && <p className={note}>{t("dash.money.unknown")}</p>}
      </div>
      <div className="min-w-0 px-4 py-3 sm:p-6">
        <p className={label}>{t("dash.money.equity")}</p>
        <p className={`${figure} text-fin-equity`}>{money(equity)}</p>
        <p className={note}>
          {equityPct != null ? t("dash.money.equity_pct", { pct: Math.round(equityPct * 100) }) : equity == null ? t("dash.money.unknown") : ""}
        </p>
      </div>
    </Link>
  );
}

/** One recommendation, fixed wording from data already loaded — no model call on dashboard load. */
function RecommendedNext({ pendingSystems, priority }: { pendingSystems: number; priority: Priority | null }) {
  const { t } = useLanguage();
  const confirming = pendingSystems > 0;
  const asksReview = confirming && !priority?.selected;
  const showPriority = !!priority && !asksReview;
  const button = "h-auto min-h-11 w-full whitespace-normal rounded-full px-3 py-2 text-center text-sm font-semibold leading-tight";
  // Wording specific to the saved priority; advisor priorities carry a natural question.
  const action = priority?.selected ? priorityAction(priority.key, priority.to) : null;
  const label = action
    ? t(action.label, action.system ? { system: t(`care.system.${action.system}` as TranslationKey).toLowerCase() } : undefined)
    : null;
  const primary = `${button} bg-sucasa-orange text-sucasa-orange-foreground shadow-soft hover:bg-sucasa-orange/90`;
  return (
    <section className="relative overflow-hidden rounded-3xl bg-card p-4 pl-5 shadow-soft sm:p-6 sm:pl-7" data-testid="recommended-next">
      <span className="absolute inset-y-0 left-0 w-1.5 bg-sucasa-orange" aria-hidden />
      <p className="text-[10px] font-bold uppercase tracking-wide text-sucasa-orange sm:text-xs">{t("dash.next.label")}</p>
      <h2 className="mt-1 text-lg font-bold leading-snug text-sucasa-navy sm:text-xl">
        {showPriority ? priority.title : confirming ? t("dash.next.confirm_title") : t("dash.next.clear_title")}
      </h2>
      <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
        {showPriority ? priority.why : confirming ? t("dash.ai.confirm_body") : t("dash.ai.clear_body")}
      </p>
      <div className={`mt-3 grid gap-2 sm:max-w-md ${asksReview ? "" : "grid-cols-2"}`}>
        {priority?.selected ? (
          <Button asChild className={primary}>
            {priority.to === "/assistant" ? (
              <Link to="/assistant" search={{ topic: action?.question ? t(action.question) : (priority.topic ?? priority.title) }}>{label ?? t("care.priorities.continue")}</Link>
            ) : priority.to ? (
              <Link to={priority.to}>{label ?? t("fr.plan.open_action")}</Link>
            ) : (
              <Link to="/home-care" hash="priorities">{label ?? t("dash.ai.open_priority")}</Link>
            )}
          </Button>
        ) : asksReview ? (
          <Button asChild className={primary}>
            <Link to="/home-care" search={{ open: "systems", review: "all" }}>{t("dash.ai.review")}</Link>
          </Button>
        ) : (
          <Button asChild className={primary}>
            <Link to="/home-care">{priority ? t("dash.ai.open_priority") : t("dash.ai.see_care")}</Link>
          </Button>
        )}
        {!asksReview && (
          <Button asChild variant="outline" className={`${button} text-sucasa-navy`}>
            <Link to="/home-care" search={{ open: "systems", review: "all" }}>{t("dash.ai.review")}</Link>
          </Button>
        )}
      </div>
    </section>
  );
}

/** A gentle, dismissible nudge to the existing system review. "Maybe later" hides it for a week on this device. */
function SystemsNotice({ userId }: { userId: string }) {
  const { t } = useLanguage();
  const storageKey = `sucasa.systems_notice.${userId}`;
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      const until = Number(window.localStorage.getItem(storageKey) ?? 0);
      setShow(!(until > Date.now()));
    } catch {
      setShow(true);
    }
  }, [storageKey]);
  if (!show) return null;
  const later = () => {
    try {
      window.localStorage.setItem(storageKey, String(Date.now() + 7 * 24 * 60 * 60 * 1000));
    } catch {
      /* storage unavailable: hidden for this visit only */
    }
    setShow(false);
  };
  return (
    <section className="rounded-3xl border border-surface-intelligence-border bg-surface-intelligence p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-card">
          <Sparkles className="h-4 w-4 text-intelligence-accent" />
        </span>
        <p className="min-w-0 text-sm leading-relaxed text-foreground">{t("dash.systems_notice.body")}</p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
        <Button variant="ghost" className="min-h-11 rounded-full" onClick={later}>
          {t("dash.systems_notice.later")}
        </Button>
        <Button asChild className="min-h-11 rounded-full">
          <Link to="/home-care" search={{ open: "systems", review: "all" }}>{t("care.review_systems")}</Link>
        </Button>
      </div>
    </section>
  );
}

/** Four rings, each from a figure already on this screen; an unknown one keeps its neutral track and a dash. */
function HomeHealth({
  equityShare,
  maintenance,
  systemsShare,
  documentsShare,
}: { equityShare: number | null; maintenance: MaintenanceHealth | null; systemsShare: number | null; documentsShare: number | null }) {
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
          <ProgressRing value={equityShare} className={`${ring} text-status-positive`}>
            <span className={number}>{percent(equityShare)}</span>
          </ProgressRing>
          <span className={name}>{t("dash.health.ring.equity")}</span>
        </Link>
        <Link to="/home-care" aria-label={t("dash.health.ring.maintenance_open")} className={tile}>
          <ProgressRing value={maintenanceShare} delay={120} className={`${ring} text-sucasa-orange`}>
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
        <Link to="/home-care" search={{ open: "systems", review: "all" }} aria-label={t("dash.ai.review")} className={tile}>
          <ProgressRing value={systemsShare} delay={240} className={`${ring} text-health-teal`}>
            <span className={number}>{percent(systemsShare)}</span>
          </ProgressRing>
          <span className={name}>{t("dash.health.ring.systems")}</span>
        </Link>
        <Link to="/documents" aria-label={t("dash.health.ring.documents_open")} className={tile} data-testid="documents-ring">
          <ProgressRing value={documentsShare} delay={360} className={`${ring} text-health-documents`}>
            <span className={number}>{percent(documentsShare)}</span>
          </ProgressRing>
          <span className={name}>{t("dash.health.ring.documents")}</span>
        </Link>
      </div>
    </section>
  );
}

/** The four key systems; each tile opens the existing review for that system. */
function SystemTiles({ systems }: { systems: SystemView[] }) {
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
                <Link
                  key={system.key}
                  to="/home-care"
                  search={{ review: system.key }}
                  aria-label={t("dash.health.open", { label })}
                  className="block min-w-0 rounded-2xl bg-card p-2.5 shadow-soft transition hover:shadow-elevated sm:p-3.5 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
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
                </Link>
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
