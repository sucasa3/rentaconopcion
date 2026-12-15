import { useEffect, useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ChevronRight,
  CircleHelp,
  FileText,
  HeartPulse,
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
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { getHomePlanCloud } from "@/lib/home-plan.functions";
import { type HomeHeroView } from "@/lib/home-hero-data";
import { useHomeRecord } from "@/hooks/use-home-record";
import { HomeownerFirstRun } from "@/components/homeowner-first-run";

import { CompleteAddressCard } from "@/components/complete-address-card";
import { useValueSnapshot } from "@/hooks/use-value-snapshot";
import { useLogOnMount } from "@/hooks/use-activity-log";
import { buildHomePlan, planCounts } from "@/lib/home-plan";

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
type Priority = { title: string; why: string; selected: boolean; to?: "/money" | "/documents" | "/assistant"; topic?: string };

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
  const planSummary = homePlan ? planCounts(homePlan) : null;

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

  const savedPriority = (cloud?.selectedKeys ?? [])
    .filter((key) => !cloud?.state[key])
    .map((key) => cloud?.items.find((item) => item.key === key))
    .find((item) => !!item);
  const priority: Priority | null = savedPriority
    ? {
        title: savedPriority.title,
        why: savedPriority.why,
        selected: true,
        ...(savedPriority.actionPath ? { to: savedPriority.actionPath } : {}),
        ...(savedPriority.actionTopic ? { topic: savedPriority.actionTopic } : {}),
      }
    : topPlanItem
      ? { title: topPlanItem.title, why: topPlanItem.why, selected: false }
      : null;

  return (
    <HomeownerShell premium>
      <main className="px-3 pb-24 pt-3 sm:px-6 sm:py-7">
        <div className="mx-auto max-w-5xl space-y-4 sm:space-y-6">
          <HomeHero
            data={heroData}
            facts={record ? { beds: record.property.beds, baths: record.property.baths, sqft: record.property.sqft } : null}
            badge={<ScoreBadge score={homeScore} preliminary={preliminary} needsConfirmation={needsConfirmation} />}
          />
          {needsAddress ? <CompleteAddressCard compact /> : null}

          <FinancialSnapshot value={heroData.value} equity={heroData.equity} equityPct={heroData.equityPct} />

          <Companion
            firstName={firstName}
            pendingSystems={pendingSystems}
            score={preliminary && !needsConfirmation ? (homeScore?.score ?? null) : null}
            priority={priority}
          />

          {/* The navy card is already asking for the review when no priority is saved. */}
          {pendingSystems > 0 && priority?.selected && userId ? <SystemsNotice userId={userId} /> : null}

          {/* On the page itself (not inside the mobile More sheet) so every homeowner can replay it. */}
          <div className="flex justify-end">
            <HomeownerFirstRun
              userId={userId}
              firstName={firstName}
              record={record}
              recordLoading={recordLoading}
              serviceLog={serviceLog ?? []}
            />
          </div>

          <HomeHealth systems={systems} />

          <CareCard
            priority={priority}
            planCount={planSummary?.next90Days ?? 0}
            documentCount={docList.length}
            historyCount={completedServiceCount(serviceLog)}
          />
        </div>
      </main>
    </HomeownerShell>
  );
}

/** Compact score on the photo; tapping it keeps the existing explanation. The engine is untouched. */
function ScoreBadge({ score, preliminary, needsConfirmation }: { score: HomeScoreResult | null; preliminary: boolean; needsConfirmation: boolean }) {
  const { t } = useLanguage();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={t("dash.score.open")}
          className="flex min-h-11 items-center gap-2 rounded-full bg-card py-1.5 pl-3.5 pr-2.5 text-left shadow-elevated transition active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="leading-tight">
            {needsConfirmation ? (
              <span className="block text-[9px] font-bold uppercase tracking-wide text-muted-foreground">{t("dash.score.label")}</span>
            ) : preliminary ? (
              <span className="block text-[9px] font-bold uppercase tracking-wide text-muted-foreground">{t("dash.score.preliminary")}</span>
            ) : null}
            <span className="block text-xs font-bold text-sucasa-navy sm:text-sm" data-testid="score-badge-label">
              {needsConfirmation ? t("dash.score.needs_confirmation") : t("dash.score.label")}
            </span>
          </span>
          {!needsConfirmation && (
            <span className="text-xl font-bold tabular-nums text-sucasa-orange sm:text-2xl" data-testid="score-badge-number">{score ? score.score : "—"}</span>
          )}
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </DialogTrigger>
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
  const figure = "mt-1 truncate text-[clamp(1.375rem,6.4vw,1.875rem)] font-bold leading-tight tabular-nums text-sucasa-navy sm:text-4xl";
  const label = "text-[10px] font-bold uppercase tracking-wide text-muted-foreground sm:text-xs";
  const note = "mt-0.5 truncate text-xs text-muted-foreground sm:text-sm";
  return (
    <Link
      to="/money"
      aria-label={t("dash.money.open")}
      className="grid grid-cols-2 divide-x divide-border rounded-3xl bg-card shadow-soft transition hover:shadow-elevated focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="min-w-0 p-4 sm:p-6">
        <p className={label}>{t("dash.money.value")}</p>
        <p className={figure}>{money(value)}</p>
        {value == null && <p className={note}>{t("dash.money.unknown")}</p>}
      </div>
      <div className="min-w-0 p-4 sm:p-6">
        <p className={label}>{t("dash.money.equity")}</p>
        <p className={figure}>{money(equity)}</p>
        <p className={note}>
          {equityPct != null ? t("dash.money.equity_pct", { pct: Math.round(equityPct * 100) }) : equity == null ? t("dash.money.unknown") : ""}
        </p>
      </div>
    </Link>
  );
}

/** SuCasa's voice on Home. Fixed wording from data already loaded — no model call on dashboard load. */
function Companion({ firstName, pendingSystems, score, priority }: { firstName: string | null; pendingSystems: number; score: number | null; priority: Priority | null }) {
  const { t } = useLanguage();
  const confirming = pendingSystems > 0;
  const welcome = firstName ? t("dash.ai.welcome", { name: firstName }) : t("dash.ai.welcome_plain");
  const primary = "min-h-12 w-full rounded-full bg-sucasa-orange text-base font-semibold text-sucasa-orange-foreground shadow-soft hover:bg-sucasa-orange/90";
  return (
    <section className="gradient-companion rounded-3xl p-5 text-primary-foreground shadow-elevated sm:p-8">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary-foreground/10">
        <Sparkles className="h-5 w-5 text-sucasa-orange" />
      </span>
      {!priority || (confirming && !priority.selected) ? (
        <>
          <h2 className="mt-4 text-2xl font-bold leading-tight sm:text-3xl">{welcome}</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-primary-foreground/85 sm:text-base">
            {confirming ? t("dash.ai.confirm_body") : t("dash.ai.clear_body")}
          </p>
        </>
      ) : (
        <>
          <p className="mt-4 text-[11px] font-bold uppercase tracking-wide text-primary-foreground/70">{t("dash.ai.next")}</p>
          <h2 className="mt-1 text-xl font-bold leading-snug sm:text-2xl">{priority.title}</h2>
          <p className="mt-2 line-clamp-3 text-[15px] leading-relaxed text-primary-foreground/85 sm:text-base">{priority.why}</p>
        </>
      )}
      <div className="mt-5 grid gap-2.5 sm:max-w-md">
        {priority?.selected ? (
          <Button asChild className={primary}>
            {priority.to === "/assistant" ? (
              <Link to="/assistant" search={{ topic: priority.topic ?? priority.title }}>{t("care.priorities.continue")}</Link>
            ) : priority.to ? (
              <Link to={priority.to}>{t("fr.plan.open_action")}</Link>
            ) : (
              <Link to="/home-care" hash="priorities">{t("dash.ai.open_priority")}</Link>
            )}
          </Button>
        ) : confirming ? (
          <Button asChild className={primary}>
            <Link to="/home-care" search={{ open: "systems", review: "all" }}>{t("dash.ai.review")}</Link>
          </Button>
        ) : (
          <Button asChild className={primary}>
            <Link to="/home-care">{priority ? t("dash.ai.open_priority") : t("dash.ai.see_care")}</Link>
          </Button>
        )}
        <Button asChild variant="outline" className="min-h-12 w-full rounded-full border-primary-foreground/30 bg-transparent text-base font-semibold text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground">
          <Link to="/home-care" search={{ open: "systems", review: "all" }}>{t("dash.ai.review")}</Link>
        </Button>
      </div>
      {confirming && score != null && (
        <p className="mt-4 text-xs leading-relaxed text-primary-foreground/65 sm:text-sm">{t("dash.ai.prelim_note", { score })}</p>
      )}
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

function HomeHealth({ systems }: { systems: SystemView[] }) {
  const { t } = useLanguage();
  const confirmed = systems.filter((item) => item.source !== "year_built").length;
  return (
    <section className="min-w-0">
      <div className="flex min-h-11 items-center justify-between gap-3 px-1">
        <h2 className="text-xs font-bold uppercase tracking-wide text-muted-foreground sm:text-sm">{t("dash.health.title")}</h2>
        <Link to="/home-care" className="flex min-h-11 items-center gap-0.5 text-sm font-semibold text-sucasa-orange">
          {t("dash.health.view_all")} <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
      {systems.length ? (
        <>
          <div className="mb-3 px-1">
            <p className="text-xs text-muted-foreground sm:text-sm">{t("dash.health.confirmed", { done: confirmed, total: systems.length })}</p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden>
              <div className="h-full rounded-full bg-status-positive" style={{ width: `${(confirmed / systems.length) * 100}%` }} />
            </div>
          </div>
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
                  className="block min-w-0 rounded-2xl bg-card p-3.5 shadow-soft transition hover:shadow-elevated focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-secondary text-sucasa-navy">{systemIcon(system.key)}</span>
                  <p className="mt-2.5 truncate text-sm font-semibold text-sucasa-navy">{label}</p>
                  <p className={`mt-1 flex items-center gap-1.5 text-xs font-semibold ${tone.text}`}>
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
        </>
      ) : (
        <div className="flex items-center gap-2.5 rounded-2xl bg-card p-4 shadow-soft">
          <CircleHelp className="h-4 w-4 shrink-0 text-muted-foreground" />
          <p className="text-sm leading-snug text-muted-foreground">{t("dash.health.empty")}</p>
        </div>
      )}
    </section>
  );
}

function CareCard({ priority, planCount, documentCount, historyCount }: { priority: Priority | null; planCount: number; documentCount: number; historyCount: number }) {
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
          {priority ? (
            <Link
              to="/home-care"
              {...(priority.selected ? { hash: "priorities" } : {})}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-2xl bg-secondary p-3.5"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sucasa-orange text-sucasa-orange-foreground"><HeartPulse className="h-4 w-4" /></span>
              <span className="min-w-0">
                <span className="block text-[10px] font-bold uppercase tracking-wide text-sucasa-orange">{t("dash.care.start_here")}</span>
                <span className="mt-0.5 line-clamp-2 block text-sm font-semibold text-sucasa-navy sm:text-base">{priority.title}</span>
                <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground sm:text-sm">{priority.why}</span>
              </span>
              <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
          ) : (
            <Link to="/home-care" className="flex min-h-11 items-center gap-3 rounded-2xl bg-secondary px-3.5 py-3 text-sm text-muted-foreground">
              <ShieldCheck className="h-4 w-4 shrink-0 text-status-nurture" /><span className="flex-1">{t("dash.care.none")}</span><ChevronRight className="h-4 w-4 shrink-0" />
            </Link>
          )}
          {planCount > 1 && <p className="mt-2 px-1 text-xs text-muted-foreground">{t("dash.care.more", { count: planCount - 1 })}</p>}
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
