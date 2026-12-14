import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, Check, Compass, Home, Sparkles, X } from "lucide-react";
import { toast } from "sonner";

import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { en } from "@/lib/i18n/en";
import type { HomeRecord } from "@/lib/home-record";
import { buildHomePlan } from "@/lib/home-plan";
import { getHomePlanCloud, saveHomePlan } from "@/lib/home-plan.functions";
import { logComponentService } from "@/lib/home-maintenance.functions";
import {
  FIRST_RUN_GOALS,
  pickDiscoveries,
  pickPlanItems,
  pickQuestions,
  readFirstRun,
  writeFirstRun,
  type FirstRunGoal,
} from "@/lib/first-run";

type StepId = "welcome" | "goals" | "discoveries" | "questions" | "plan";
type Answer = { choice: "yes" | "no" | "unsure" | null; year: string };

/**
 * The homeowner's first two minutes: welcome → goals → discoveries → quick
 * checks → Home Plan. Opens itself once for a homeowner with no saved plan and
 * can be replayed any time from its button. Everything shown comes from the
 * Home Record the dashboard already loaded.
 */
export function HomeownerFirstRun({
  userId,
  firstName,
  record,
  recordLoading,
  serviceLog,
}: {
  userId: string | null | undefined;
  firstName: string | null;
  record: HomeRecord | null;
  recordLoading: boolean;
  serviceLog: Parameters<typeof buildHomePlan>[2];
}) {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [goals, setGoals] = useState<FirstRunGoal[]>([]);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [busy, setBusy] = useState(false);

  const fetchCloud = useServerFn(getHomePlanCloud);
  const { data: cloud } = useQuery({
    queryKey: ["home-plan-cloud"],
    queryFn: () => fetchCloud(undefined),
    staleTime: 60_000,
    enabled: !!userId,
  });
  const save = useServerFn(saveHomePlan);
  const logService = useServerFn(logComponentService);

  // Opens by itself only for a homeowner who has never had a plan saved and
  // has not seen this on the device.
  useEffect(() => {
    if (!userId || !cloud || cloud.sourceHash !== null) return;
    if (readFirstRun(userId)) return;
    setOpen(true);
  }, [userId, cloud]);

  const plan = useMemo(
    () => (record ? buildHomePlan(record, new Date(), serviceLog ?? []) : null),
    [record, serviceLog],
  );
  const hasHome = !!record?.property.address;
  const discoveries = useMemo(
    () => (record && hasHome ? pickDiscoveries(record, plan, goals) : []),
    [record, hasHome, plan, goals],
  );
  // Fixed while open so answering a question does not reshuffle the step.
  const [questions, setQuestions] = useState<ReturnType<typeof pickQuestions>>([]);
  useEffect(() => {
    if (open && record && hasHome) setQuestions((q) => (q.length ? q : pickQuestions(record)));
    if (!open) setQuestions([]);
  }, [open, record, hasHome]);

  const allItems = plan ? [...plan.next90Days, ...plan.next12Months, ...plan.next3to5Years] : [];
  const planItems = plan ? pickPlanItems(plan, goals) : [];

  const steps: StepId[] = [
    "welcome",
    "goals",
    "discoveries",
    ...(questions.length ? (["questions"] as const) : []),
    "plan",
  ];
  const step = steps[Math.min(stepIndex, steps.length - 1)] ?? "welcome";
  const isLast = step === "plan";
  const thisYear = new Date().getFullYear();

  const money = (n: number) =>
    new Intl.NumberFormat(language === "es" ? "es-US" : "en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(n);
  const systemLabel = (key: string, fallback: string) => {
    const k = `care.system.${key}`;
    return k in en ? t(k as TranslationKey) : fallback;
  };

  function start() {
    setGoals(userId ? (readFirstRun(userId)?.goals ?? []) : []);
    setAnswers({});
    setStepIndex(0);
    setOpen(true);
  }

  function close(completed: boolean) {
    if (userId) writeFirstRun(userId, goals, completed);
    setOpen(false);
    setStepIndex(0);
  }

  function yearError(q: { componentKey: string; estimatedYear: number }): boolean {
    const a = answers[q.componentKey];
    if (a?.choice !== "yes") return false;
    const y = Number(a.year);
    return !Number.isInteger(y) || y <= q.estimatedYear || y > thisYear;
  }

  /** Only a confirmed past replacement is saved — through the same path Home Care uses. */
  async function saveAnswers() {
    const confirmed = questions.filter((q) => answers[q.componentKey]?.choice === "yes");
    if (confirmed.length === 0) return true;
    if (confirmed.some(yearError)) return false;
    setBusy(true);
    try {
      for (const q of confirmed) {
        const year = Number(answers[q.componentKey]?.year);
        const res = await logService({
          data: {
            componentKey: q.componentKey,
            action: "replaced",
            installedYear: year,
            servicedOn: `${year}-01-01`,
            expectedVersion: 0,
          },
        });
        if (!res.ok) toast.error(t("fr.q.save_failed"));
      }
      await queryClient.invalidateQueries({ queryKey: ["component-service-log"] });
      setAnswers({});
      return true;
    } catch {
      toast.error(t("fr.q.save_failed"));
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function activate() {
    setBusy(true);
    try {
      // Same rule as Home Care: an unchanged plan is not saved again.
      if (plan && record && allItems.length > 0 && cloud?.sourceHash !== plan.sourceHash) {
        await save({
          data: {
            sourceHash: plan.sourceHash,
            language,
            homeCity: record.property.address ?? null,
            yearBuilt: record.property.yearBuilt ?? null,
            items: allItems,
          },
        });
        await queryClient.invalidateQueries({ queryKey: ["home-plan-cloud"] });
      }
      toast.success(t("fr.plan.activated"));
      close(true);
      navigate({ to: "/home-care" });
    } catch {
      toast.error(t("fr.plan.failed"));
    } finally {
      setBusy(false);
    }
  }

  async function next() {
    if (isLast) return activate();
    if (step === "questions" && !(await saveAnswers())) return;
    setStepIndex((i) => i + 1);
  }

  const p = record?.property;
  const value = record?.financial.value.value ?? null;
  const facts: { label: string; value: string }[] = p
    ? [
        ...(p.yearBuilt != null ? [{ label: t("fr.welcome.built"), value: String(p.yearBuilt) }] : []),
        ...(p.beds != null ? [{ label: t("fr.welcome.beds"), value: String(p.beds) }] : []),
        ...(p.baths != null ? [{ label: t("fr.welcome.baths"), value: String(p.baths) }] : []),
        ...(p.sqft != null
          ? [{ label: t("fr.welcome.sqft"), value: p.sqft.toLocaleString(language) }]
          : []),
        ...(value != null ? [{ label: t("fr.welcome.value"), value: money(value) }] : []),
      ]
    : [];

  return (
    <>
      <button
        onClick={start}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary"
      >
        <Compass className="h-3.5 w-3.5 text-primary" /> {t("fr.trigger")}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-foreground/40 backdrop-blur-sm sm:place-items-center sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("fr.trigger")}
            className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-border bg-card shadow-elevated sm:max-w-lg sm:rounded-3xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-surface-intelligence">
                  <Sparkles className="h-3.5 w-3.5 text-intelligence-accent" />
                </span>
                <p className="truncate text-sm font-semibold text-sucasa-navy">SuCasa</p>
                <p className="shrink-0 text-xs text-muted-foreground">
                  {t("fr.step", { n: Math.min(stepIndex, steps.length - 1) + 1, total: steps.length })}
                </p>
              </div>
              <button
                onClick={() => close(false)}
                aria-label={t("fr.close")}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex gap-1.5 px-5 pt-3">
              {steps.map((s, i) => (
                <span
                  key={s}
                  className={`h-1 flex-1 rounded-full ${i <= stepIndex ? "bg-action-primary" : "bg-muted"}`}
                />
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
              {step === "welcome" && (
                <div>
                  <Say
                    title={firstName ? t("fr.welcome.hi", { name: firstName }) : t("fr.welcome.hi_noname")}
                    body={t("fr.welcome.body")}
                  />
                  <div className="mt-4 rounded-2xl border border-border bg-secondary/40 p-4">
                    <div className="flex items-start gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sucasa-navy text-primary-foreground">
                        <Home className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          {t("fr.welcome.your_home")}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold leading-snug text-sucasa-navy">
                          {p?.address ??
                            (recordLoading ? t("fr.welcome.loading") : t("fr.welcome.no_address"))}
                        </p>
                      </div>
                    </div>
                    {facts.length > 0 && (
                      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                        {facts.map((f) => (
                          <div key={f.label} className="min-w-0">
                            <dt className="text-[11px] text-muted-foreground">{f.label}</dt>
                            <dd className="truncate text-sm font-semibold tabular-nums">{f.value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>
                </div>
              )}

              {step === "goals" && (
                <div>
                  <Say title={t("fr.goals.title")} body={t("fr.goals.body")} />
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {FIRST_RUN_GOALS.map((g) => {
                      const active = goals.includes(g);
                      return (
                        <button
                          key={g}
                          aria-pressed={active}
                          onClick={() =>
                            setGoals((prev) => (active ? prev.filter((x) => x !== g) : [...prev, g]))
                          }
                          className={`flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left text-sm font-medium transition ${
                            active
                              ? "border-action-primary bg-surface-intelligence text-sucasa-navy"
                              : "border-border hover:bg-secondary"
                          }`}
                        >
                          <span className="min-w-0">{t(`fr.goal.${g}`)}</span>
                          <span
                            className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${
                              active
                                ? "border-action-primary bg-action-primary text-action-primary-foreground"
                                : "border-border"
                            }`}
                          >
                            {active && <Check className="h-3 w-3" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground">{t("fr.goals.private")}</p>
                </div>
              )}

              {step === "discoveries" && (
                <div>
                  <Say
                    title={t("fr.disc.title")}
                    body={discoveries.length ? t("fr.disc.body") : t("fr.disc.none")}
                  />
                  <ul className="mt-4 space-y-2">
                    {discoveries.map((d) => {
                      const vars: Record<string, string | number> = { ...d.vars };
                      for (const k of ["amount", "low", "high"]) {
                        const v = vars[k];
                        if (typeof v === "number") vars[k] = money(v);
                      }
                      if (d.systemKeys) {
                        vars["systems"] = d.systemKeys
                          .map((k) =>
                            systemLabel(k, record?.physical.timeline.find((x) => x.key === k)?.label ?? k),
                          )
                          .join(", ");
                      }
                      return (
                        <li
                          key={d.id}
                          className="rounded-2xl border border-surface-intelligence-border bg-surface-intelligence p-4"
                        >
                          <p className="text-sm font-semibold text-sucasa-navy">
                            {t(`fr.disc.${d.id}.title`, vars)}
                          </p>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {t(`fr.disc.${d.id}.body`, vars)}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {step === "questions" && (
                <div>
                  <Say title={t("fr.q.title")} />
                  <div className="mt-4 space-y-4">
                    {questions.map((q) => {
                      const a = answers[q.componentKey] ?? { choice: null, year: "" };
                      const set = (next: Partial<Answer>) =>
                        setAnswers((prev) => ({ ...prev, [q.componentKey]: { ...a, ...next } }));
                      return (
                        <fieldset key={q.componentKey} className="rounded-2xl border border-border p-4">
                          <legend className="sr-only">{systemLabel(q.componentKey, q.label)}</legend>
                          <p className="text-sm font-medium">
                            {t("fr.q.ask", {
                              system: systemLabel(q.componentKey, q.label).toLowerCase(),
                              year: q.estimatedYear,
                            })}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {(["yes", "no", "unsure"] as const).map((c) => (
                              <button
                                key={c}
                                aria-pressed={a.choice === c}
                                onClick={() => set({ choice: c })}
                                className={`min-h-11 rounded-full border px-4 text-sm font-medium ${
                                  a.choice === c
                                    ? "border-action-primary bg-action-primary text-action-primary-foreground"
                                    : "border-border hover:bg-secondary"
                                }`}
                              >
                                {t(`fr.q.${c}`)}
                              </button>
                            ))}
                          </div>
                          {a.choice === "yes" && (
                            <label className="mt-3 block text-sm">
                              <span className="text-muted-foreground">{t("fr.q.year")}</span>
                              <input
                                inputMode="numeric"
                                maxLength={4}
                                value={a.year}
                                onChange={(e) => set({ year: e.target.value.replace(/\D/g, "") })}
                                className="mt-1 block h-11 w-32 rounded-xl border border-input bg-background px-3 text-base tabular-nums"
                              />
                              {a.year.length === 4 && yearError(q) && (
                                <span className="mt-1 block text-xs text-status-risk">
                                  {t("fr.q.year_invalid", { min: q.estimatedYear + 1, max: thisYear })}
                                </span>
                              )}
                            </label>
                          )}
                        </fieldset>
                      );
                    })}
                  </div>
                </div>
              )}

              {step === "plan" && (
                <div>
                  <Say
                    title={t("fr.plan.title")}
                    body={planItems.length ? t("fr.plan.body") : t("fr.plan.empty")}
                  />
                  <ol className="mt-4 space-y-2">
                    {planItems.map((item, i) => (
                      <li key={item.key} className="flex gap-3 rounded-2xl border border-border p-4">
                        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-sucasa-navy text-xs font-semibold text-primary-foreground">
                          {i + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold leading-snug">{item.title}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">{item.why}</p>
                          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium text-sucasa-navy">
                            <span>{t(`fr.plan.h.${item.horizon}`)}</span>
                            {item.costBand && item.costBand.high > 0 && (
                              <span className="text-muted-foreground">
                                {t("fr.plan.cost", {
                                  low: money(item.costBand.low),
                                  high: money(item.costBand.high),
                                })}
                              </span>
                            )}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                  {allItems.length > planItems.length && (
                    <p className="mt-3 text-xs text-muted-foreground">
                      {t("fr.plan.more", { count: allItems.length - planItems.length })}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">{t("fr.plan.note")}</p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button
                onClick={() => (stepIndex === 0 ? close(false) : setStepIndex((i) => i - 1))}
                disabled={busy}
                className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                {stepIndex === 0 ? (
                  t("fr.skip")
                ) : (
                  <>
                    <ArrowLeft className="h-4 w-4" /> {t("common.back")}
                  </>
                )}
              </button>
              <button
                onClick={next}
                disabled={busy || (step === "questions" && questions.some(yearError))}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-action-primary px-5 text-sm font-semibold text-action-primary-foreground disabled:opacity-50"
              >
                {isLast
                  ? busy
                    ? t("fr.plan.activating")
                    : t("fr.plan.activate")
                  : busy
                    ? t("fr.q.saving")
                    : t("common.continue")}
                {!isLast && <ArrowRight className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** SuCasa speaking: one short line, optional supporting sentence. */
function Say({ title, body }: { title: string; body?: string }) {
  return (
    <div>
      <h2 className="text-xl font-semibold leading-tight tracking-tight text-sucasa-navy">{title}</h2>
      {body && <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p>}
    </div>
  );
}
