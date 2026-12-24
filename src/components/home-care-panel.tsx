import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { useHomeIntel } from "@/hooks/use-home-intel";
import {
  getMyComponentServiceLog,
  logComponentService,
} from "@/lib/home-maintenance.functions";
import {
  Wrench,
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  RotateCw,
  HeartPulse,
  CircleHelp,
} from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  buildMaintenanceTimeline,
  buildUnknownSystemItem,
  type TimelineItem,
} from "@/lib/maintenance-rules";
import { toCategorySlug } from "@/lib/mock-data";
import { buildSeasonalTasks, SEASONAL_PREFIX } from "@/lib/seasonal-tasks";
import { NextStepCard } from "@/components/next-step-card";
import { DiyGuideButton } from "@/components/diy-guide-dialog";
import { MarkComponentDoneDialog } from "@/components/mark-component-done-dialog";
import { SectionHero, type HeroTone } from "@/components/section-hero";
import { listInspectionFindings } from "@/lib/inspection.functions";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useT, type TranslationKey } from "@/lib/i18n";

/** Component/task labels live in the dictionary so the list reads in one language. */
const SYSTEM_KEYS = ["roof", "hvac", "water_heater", "windows", "electrical", "siding"] as const;
const SEASONAL_KEYS = [
  "hvac_filter",
  "gutters",
  "water_heater_flush",
  "dryer_vent",
  "smoke_detectors",
  "exterior_caulk",
] as const;

function systemLabelKey(key: string): TranslationKey | null {
  return (SYSTEM_KEYS as readonly string[]).includes(key)
    ? (`care.system.${key}` as TranslationKey)
    : null;
}
function seasonalKey(key: string, part: "label" | "hint"): TranslationKey | null {
  return (SEASONAL_KEYS as readonly string[]).includes(key)
    ? (`care.seasonal.${key}.${part}` as TranslationKey)
    : null;
}

export function HomeCarePanel({
  onGoToDocuments,
  focusSystem,
  openLogRequest = 0,
}: {
  /** Increment to open the existing service-log dialog (onboarding). Presentation only. */
  openLogRequest?: number;
  onGoToDocuments?: () => void;
  /** Optional system key from ?system= — that system is expanded and highlighted. */
  focusSystem?: string;
}) {
  const t = useT();
  const fetchLog = useServerFn(getMyComponentServiceLog);
  const logService = useServerFn(logComponentService);
  const fetchFindings = useServerFn(listInspectionFindings);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [markItem, setMarkItem] = useState<TimelineItem | null>(null);
  // True only when the dialog was opened for a system with no canonical record.
  const [markNeedsYear, setMarkNeedsYear] = useState(false);

  const [showAll, setShowAll] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const { intel: okIntel, isLoading } = useHomeIntel();

  // Focused system (?system=): scroll it into view and flash a strong accent once.
  const focusRef = useRef<HTMLDivElement | null>(null);
  const [focusFlash, setFocusFlash] = useState(false);
  useEffect(() => {
    if (!focusSystem || isLoading) return;
    setFocusFlash(true);
    const node = focusRef.current;
    if (node) {
      node.scrollIntoView({ behavior: "smooth", block: "center" });
      node.focus({ preventScroll: true });
    }
    const timer = window.setTimeout(() => setFocusFlash(false), 2600);
    return () => window.clearTimeout(timer);
  }, [focusSystem, isLoading]);

  useEffect(() => {
    if (!openLogRequest || isLoading) return;
    const yb = okIntel?.detail?.yearBuilt ?? null;
    const pe = okIntel?.permits?.events ?? [];
    const list = yb || pe.length ? buildMaintenanceTimeline(yb, pe, new Date(), serviceLog ?? []) : [];
    const pick = list.find((i) => i.status === "overdue") ?? list.find((i) => i.status === "due_soon") ?? list[0];
    if (pick) { setMarkNeedsYear(false); setMarkItem(pick); return; }
    const synthetic = buildUnknownSystemItem("hvac");
    if (synthetic) { setMarkNeedsYear(true); setMarkItem(synthetic); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openLogRequest, isLoading]);

  const { data: findings } = useQuery({
    queryKey: ["inspection-findings"],
    queryFn: () => fetchFindings({ data: {} }),
    staleTime: 5 * 60_000,
  });

  const { data: serviceLog } = useQuery({
    queryKey: ["component-service-log"],
    queryFn: () => fetchLog(undefined),
    staleTime: 60_000,
  });

  const seasonal = buildSeasonalTasks(serviceLog ?? []);

  async function completeSeasonal(key: string) {
    setSavingKey(key);
    const res = await logService({
      data: {
        componentKey: `${SEASONAL_PREFIX}${key}`,
        action: "serviced",
        servicedOn: new Date().toISOString().slice(0, 10),
      },
    });
    setSavingKey(null);
    if (res.ok) {
      toast.success(t("care.toast.logged"));
      qc.invalidateQueries({ queryKey: ["component-service-log"] });
    } else {
      toast.error(res.error ?? t("care.toast.error"));
    }
  }

  if (isLoading) {
    return (
      <div className="rounded-3xl border border-border bg-card p-6 shadow-soft">
        <p className="text-sm text-muted-foreground">{t("care.loading")}</p>
      </div>
    );
  }

  const ok = okIntel;
  const yearBuilt = ok?.detail?.yearBuilt ?? null;
  const permitEvents = ok?.permits?.events ?? [];
  const hasSystems = !!yearBuilt || permitEvents.length > 0;

  const items: TimelineItem[] = hasSystems
    ? buildMaintenanceTimeline(yearBuilt, permitEvents, new Date(), serviceLog ?? [])
    : [];

  const overdue = items.filter((i) => i.status === "overdue");
  const dueSoon = items.filter((i) => i.status === "due_soon");
  // Only a recorded date can make something "late"; an age guessed from the build year cannot.
  const known = (i: TimelineItem) => i.source !== "year_built";
  const nextStep = overdue.find(known) ?? dueSoon.find(known) ?? null;

  const findingCount = (findings ?? []).length;
  const urgentFindings = (findings ?? []).filter(
    (f: any) => f.urgency === "immediate" || f.urgency === "12_months",
  ).length;

  type CareRow = {
    key: string;
    kind: "system" | "routine";
    label: string;
    detail: string;
    timing: string;
    status: "overdue" | "due_soon" | "confirm" | "optional" | "ok";
    item?: TimelineItem;
    taskKey?: string;
    category?: string;
  };

  const systemRows: CareRow[] = items.map((item) => {
    const labelKey = systemLabelKey(item.key);
    if (item.source === "year_built") {
      return {
        key: `sys-${item.key}`,
        kind: "system",
        label: labelKey ? t(labelKey) : item.label,
        detail: t("care.detail.confirm"),
        timing: t("dash.health.confirm_age"),
        status: "confirm",
        item,
      };
    }
    return {
      key: `sys-${item.key}`,
      kind: "system",
      label: labelKey ? t(labelKey) : item.label,
      detail:
        item.status === "overdue"
          ? t("care.detail.overdue", { year: item.installedYear })
          : item.status === "due_soon"
            ? t("care.detail.due_soon", { year: item.installedYear })
            : t("care.detail.ok", { year: item.installedYear }),
      timing:
        item.status === "overdue"
          ? t("care.timing.late")
          : item.status === "due_soon"
            ? t("care.timing.soon")
            : t("care.timing.years_left", { years: item.yearsLeft }),
      status:
        item.status === "overdue" ? "overdue" : item.status === "due_soon" ? "due_soon" : "ok",
      item,
    };
  });

  const routineRows: CareRow[] = seasonal.map((task) => {
    const lk = seasonalKey(task.key, "label");
    const hk = seasonalKey(task.key, "hint");
    const hint = hk ? t(hk) : task.hint;
    return {
      key: `seasonal-${task.key}`,
      kind: "routine",
      label: lk ? t(lk) : task.label,
      // No date on record means no schedule yet: offered as optional, never as coming up.
      detail: task.suggested
        ? t("care.routine.optional", { hint, months: task.everyMonths })
        : task.due
        ? t("care.routine.due", { hint, months: task.everyMonths })
        : task.lastDone
          ? t("care.routine.done_on", { hint, date: task.lastDone })
          : t("care.routine.done_recently", { hint }),
      timing: task.suggested ? t("care.timing.optional") : task.due ? t("care.timing.soon") : t("care.legend.ok"),
      status: task.suggested ? "optional" : task.due ? "due_soon" : "ok",
      taskKey: task.key,
      category: task.category,
    };
  });

  // The focused system only ever reflects canonical timeline evidence.
  const focusKey = focusSystem && systemLabelKey(focusSystem) ? focusSystem : null;
  const focusItem = focusKey ? (items.find((i) => i.key === focusKey) ?? null) : null;
  const focusLabel = focusKey ? t(systemLabelKey(focusKey)!) : null;

  const RANK: Record<string, number> = { overdue: 0, due_soon: 1, confirm: 1, ok: 2, optional: 3 };
  const rows: CareRow[] = [...systemRows, ...routineRows].sort((a, b) => {
    const r = RANK[a.status] - RANK[b.status];
    if (r !== 0) return r;
    // Within the same urgency, big systems come before routine upkeep.
    return (a.kind === "system" ? 0 : 1) - (b.kind === "system" ? 0 : 1);
  });

  const attentionCount = rows.filter((r) => r.status !== "ok" && r.status !== "optional").length;
  // Keep the screen calm: what needs you, plus one healthy item for reassurance.
  const defaultVisible = Math.max(attentionCount + 1, 4);

  const baseVisible = showAll ? rows : rows.slice(0, defaultVisible);
  // A focused system is always listed, even if it would normally be collapsed away.
  const focusRow = focusKey ? rows.find((r) => r.key === `sys-${focusKey}`) : undefined;
  const visibleRows =
    focusRow && !baseVisible.includes(focusRow) ? [...baseVisible, focusRow] : baseVisible;
  const hiddenCount = rows.length - visibleRows.length;

  const lateCount = rows.filter((r) => r.status === "overdue").length;
  const soonCount = rows.filter((r) => r.status === "due_soon").length;

  // A system that is only late by its estimated age (from the year built) is not an urgent warning.
  const confirmedLate = overdue.some((i) => i.source !== "year_built");
  const tone: HeroTone = !hasSystems
    ? "setup"
    : confirmedLate
      ? "urgent"
      : lateCount > 0
        ? "opportunity"
      : soonCount > 0
        ? "opportunity"
        : "calm";

  const status = !hasSystems
    ? t("care.status.setup")
    : lateCount > 0
      ? soonCount > 0
        ? t(lateCount === 1 ? "care.status.late_one_soon" : "care.status.late_many_soon", {
            count: lateCount,
            soon: soonCount,
          })
        : t(lateCount === 1 ? "care.status.late_one" : "care.status.late_many", {
            count: lateCount,
          })
      : soonCount > 0
        ? t(soonCount === 1 ? "care.status.soon_one" : "care.status.soon_many", {
            count: soonCount,
          })
        : t("care.status.all_good");

  const connectNote =
    findingCount > 0
      ? urgentFindings > 0
        ? t(
            findingCount === 1
              ? "care.connect.findings_one_urgent"
              : "care.connect.findings_many_urgent",
            { count: findingCount, urgent: urgentFindings },
          )
        : t(findingCount === 1 ? "care.connect.findings_one" : "care.connect.findings_many", {
            count: findingCount,
          })
      : t("care.connect.none");

  return (
    <div className="space-y-4">
      <SectionHero
        plain
        icon={HeartPulse}
        eyebrow={t("care.hero.eyebrow")}
        title={t("care.hero.title")}
        subtitle={t("care.hero.subtitle")}
        status={status}
        tone={tone}
        actionLabel={
          !hasSystems
            ? t("care.action.add_details")
            : nextStep
              ? t("care.action.start")
              : undefined
        }
        onAction={
          !hasSystems
            ? () => navigate({ to: "/onboarding" })
            : nextStep
              ? () => setMarkItem(nextStep)
              : undefined
        }
        connectNote={connectNote}
        connectLabel={onGoToDocuments ? t("care.connect.label") : undefined}
        onConnect={onGoToDocuments}
      />

      {focusKey && focusLabel && (
        <div
          ref={focusRef}
          tabIndex={-1}
          aria-live="polite"
          className={`scroll-mt-24 rounded-3xl border-2 bg-card p-4 shadow-soft outline-none transition-all sm:p-6 ${
            focusFlash
              ? "border-primary ring-4 ring-primary/25"
              : focusItem?.status === "overdue" && focusItem.source !== "year_built"
                ? "border-destructive/40"
                : focusItem?.status === "due_soon"
                  ? "border-accent-foreground/40"
                  : "border-border"
          }`}
        >
          <h3 className="text-lg font-bold">{focusLabel}</h3>

          {focusItem ? (
            <>
              {focusItem.source === "year_built" && (
                <p className="mt-3 rounded-2xl bg-secondary p-3 text-sm text-muted-foreground">
                  <span className="font-semibold text-foreground">{t("dash.health.confirm_age")}.</span> {t("care.detail.confirm")}
                </p>
              )}
              {focusItem.source !== "year_built" && (focusItem.status === "overdue" || focusItem.status === "due_soon") && (
                <div className="mt-3 rounded-2xl bg-secondary p-3">
                  <p className="text-sm font-semibold">{t("care.focus.why")}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t("care.focus.last_known", {
                      source: t(
                        focusItem.confirmed
                          ? "care.focus.source_confirmed"
                          : focusItem.source === "logged"
                          ? "care.focus.source_logged"
                          : focusItem.source === "permit"
                            ? "care.focus.source_permit"
                            : "care.focus.source_records",
                      ),
                      year: focusItem.installedYear,
                    })}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {t("care.focus.window", {
                      years: focusItem.expectedYear - focusItem.installedYear,
                    })}
                  </p>
                </div>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setMarkItem(focusItem)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-4 text-sm font-semibold hover:bg-secondary"
                >
                  <CheckSquare className="h-4 w-4" />
                  {t("care.focus.update_info")}
                </button>
                <Link
                  to="/request"
                  search={{ category: toCategorySlug(focusItem.category ?? focusItem.label) }}
                  className="inline-flex min-h-[44px] items-center rounded-full gradient-brand px-4 text-sm font-semibold text-white"
                >
                  {t("care.focus.request_service")}
                </Link>
              </div>
            </>
          ) : (
            <>
              <p className="mt-2 text-sm text-muted-foreground">{t("care.focus.no_info")}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    const synthetic = buildUnknownSystemItem(focusKey);
                    if (synthetic) {
                      setMarkNeedsYear(true);
                      setMarkItem(synthetic);
                    }
                  }}
                  className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-4 text-sm font-semibold hover:bg-secondary"
                >
                  {t("care.focus.add_details", { system: focusLabel })}
                </button>
                <Link
                  to="/request"
                  search={{ category: toCategorySlug(focusLabel) }}
                  className="inline-flex min-h-[44px] items-center rounded-full gradient-brand px-4 text-sm font-semibold text-white"
                >
                  {t("care.focus.request_service")}
                </Link>
              </div>
            </>
          )}
        </div>
      )}

      <div className="rounded-3xl border border-border bg-card p-4 shadow-soft sm:p-6">
        {nextStep && <NextStepCard item={nextStep} onMarkDone={() => setMarkItem(nextStep)} />}

        {rows.length === 0 ? (
          <p className="rounded-2xl border border-border p-4 text-sm text-muted-foreground">
            {t("care.empty")}
          </p>
        ) : (
          <>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-destructive" /> {t("care.legend.late")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-accent-foreground/70" />{" "}
                {t("care.legend.soon")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-growth" /> {t("care.legend.ok")}
              </span>
            </div>

            <ul className="mt-3 space-y-2.5">
              {visibleRows.map((row) => (
                <li
                  key={row.key}
                  className={`rounded-2xl border p-4 ${
                    row.status === "overdue"
                      ? "border-destructive/30 bg-destructive/5"
                      : row.status === "due_soon"
                        ? "border-border bg-accent/40"
                        : "border-border bg-card"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${
                        row.status === "overdue"
                          ? "bg-destructive/10 text-destructive"
                          : row.status === "due_soon"
                            ? "bg-background text-foreground"
                            : (row.status === "confirm" || row.status === "optional")
                              ? "bg-secondary text-muted-foreground"
                              : "bg-growth/10 text-growth"
                      }`}
                    >
                      {row.status === "overdue" ? (
                        <AlertTriangle className="h-6 w-6" />
                      ) : row.status === "due_soon" ? (
                        row.kind === "system" ? (
                          <Wrench className="h-6 w-6" />
                        ) : (
                          <RotateCw className="h-6 w-6" />
                        )
                      ) : (row.status === "confirm" || row.status === "optional") ? (
                        <CircleHelp className="h-6 w-6" />
                      ) : (
                        <CheckCircle2 className="h-6 w-6" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            row.status === "overdue"
                              ? "bg-destructive"
                              : row.status === "due_soon"
                                ? "bg-accent-foreground/70"
                                : (row.status === "confirm" || row.status === "optional")
                                  ? "bg-muted-foreground/50"
                                  : "bg-growth"
                          }`}
                          aria-hidden
                        />
                        <p className="truncate text-base font-semibold">{row.label}</p>
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                        {row.detail}
                      </p>
                      {row.kind === "system" &&
                        row.item &&
                        (() => {
                          const latest = (serviceLog ?? []).find((e) => e.componentKey === row.item!.key);
                          return latest?.enteredByRole === "agent" ? (
                            <p className="mt-1 text-xs font-semibold text-primary">
                              {t(latest.entryKind === "updated" ? "hs.by_agent_updated" : "hs.by_agent_added")}
                            </p>
                          ) : null;
                        })()}
                      <p className="mt-1 text-xs font-medium text-muted-foreground">
                        {row.kind === "system" ? t("care.kind.system") : t("care.kind.routine")} ·{" "}
                        {row.timing}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {row.kind === "system" && row.item ? (
                      <>
                        <button
                          onClick={() => setMarkItem(row.item!)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-4 text-sm font-semibold hover:bg-secondary"
                        >
                          <CheckSquare className="h-4 w-4" />
                          {row.item.source === "logged"
                            ? t("care.btn.update")
                            : t("care.btn.did_it")}
                        </button>
                        {(row.status === "overdue" || row.status === "due_soon") && (
                          <Link
                            to="/request"
                            search={{
                              category: toCategorySlug(row.item.category ?? row.item.label),
                            }}
                            className="inline-flex min-h-[44px] items-center rounded-full gradient-brand px-4 text-sm font-semibold text-white"
                          >
                            {t("care.btn.get_help")}
                          </Link>
                        )}
                      </>
                    ) : row.taskKey ? (
                      <>
                        <DiyGuideButton
                          target={{
                            key: `${SEASONAL_PREFIX}${row.taskKey}`,
                            label: row.label,
                            category: row.category,
                          }}
                        />
                        <button
                          disabled={savingKey === row.taskKey}
                          onClick={() => {
                            if (row.taskKey) completeSeasonal(row.taskKey);
                          }}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-4 text-sm font-semibold hover:bg-secondary disabled:opacity-50"
                        >
                          <CheckSquare className="h-4 w-4" />
                          {savingKey === row.taskKey
                            ? t("common.saving")
                            : row.status === "ok"
                              ? t("care.btn.did_again")
                              : t("care.btn.did_it")}
                        </button>
                      </>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>

            {hiddenCount > 0 && (
              <button
                onClick={() => setShowAll((v) => !v)}
                className="mt-3 min-h-[48px] w-full rounded-2xl border border-border text-sm font-semibold hover:bg-secondary"
              >
                {showAll ? t("care.btn.show_less") : t("care.btn.see_all", { count: rows.length })}
              </button>
            )}
          </>
        )}
      </div>

      {markItem && (
        <MarkComponentDoneDialog
          key={`${markItem.key}-${markNeedsYear ? "new" : "log"}`}
          item={markItem}
          requireYearConfirm={markNeedsYear}
          open={!!markItem}
          onOpenChange={(o) => {
            if (!o) {
              setMarkItem(null);
              setMarkNeedsYear(false);
            }
          }}
        />
      )}
    </div>
  );
}
