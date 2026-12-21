import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, Check, Compass, Home, Sparkles, X } from "lucide-react";
import { toast } from "sonner";

import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { en } from "@/lib/i18n/en";
import type { HomeRecord } from "@/lib/home-record";
import { buildHomePlan, type PlanItem } from "@/lib/home-plan";
import { getHomePlanCloud, saveHomePlan } from "@/lib/home-plan.functions";
import {
  FIRST_RUN_GOAL_OPTIONS,
  pickDiscoveries,
  type Discovery,
  type FirstRunGoal,
} from "@/lib/first-run";
import {
  FIRST_RUN_QUICK_REPLIES,
  firstRunFollowUp,
  firstRunPlanSave,
  proposeFirstRunActions,
  rentalCashflowInputs,
  type FirstRunActionSuggestion,
  type FirstRunIntent,
} from "@/lib/first-run-actions";

import { closeGoals, shouldInviteGoals } from "@/lib/homeowner-goals";
import { useHomeownerGoals } from "@/hooks/use-homeowner-goals";

type StepId = "welcome" | "goals" | "question" | "summary";
type MoveAnswer = "sell" | "rent" | "exploring";

/**
 * Welcome → goals → (one question, only when it changes the first steps) →
 * a short personal summary. Priorities are saved automatically; nothing here
 * calls a model.
 */
export function HomeownerFirstRun({
  userId,
  firstName,
  record,
  recordLoading,
  serviceLog,
  goalsOnly = false,
}: {
  userId: string | null | undefined;
  firstName: string | null;
  record: HomeRecord | null;
  recordLoading: boolean;
  serviceLog: Parameters<typeof buildHomePlan>[2];
  /** SuCasa AI's permanent goals editor: same dialog and account storage, no plan changes. */
  goalsOnly?: boolean;
}) {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [goals, setGoals] = useState<FirstRunGoal[]>([]);
  const [answer, setAnswer] = useState<MoveAnswer | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchCloud = useServerFn(getHomePlanCloud);
  const { data: cloud } = useQuery({
    queryKey: ["home-plan-cloud"],
    queryFn: () => fetchCloud(undefined),
    staleTime: 60_000,
    enabled: !!userId,
  });
  const save = useServerFn(saveHomePlan);
  const { goals: savedGoals, loaded: goalsLoaded, save: saveGoals } = useHomeownerGoals(userId);

  // Opens by itself only for a homeowner who has never had a plan saved and has
  // neither answered nor skipped the goals on any device. Replay is manual thereafter.
  const invite = !goalsOnly && !!userId && !!cloud && goalsLoaded && shouldInviteGoals(savedGoals, cloud.sourceHash !== null);
  useEffect(() => {
    if (invite) setOpen(true);
  }, [invite]);

  const plan = useMemo(
    () => (record ? buildHomePlan(record, new Date(), serviceLog ?? []) : null),
    [record, serviceLog],
  );
  const hasHome = !!record?.property.address;
  const discoveries = useMemo(
    () => (record && hasHome ? pickDiscoveries(record, plan, goals) : []),
    [record, hasHome, plan, goals],
  );
  const allItems = plan ? [...plan.next90Days, ...plan.next12Months, ...plan.next3to5Years] : [];

  // The goals already say what the homeowner wants; a question is asked only
  // when its answer changes which first steps are suggested.
  const followUp = firstRunFollowUp(goals);
  const steps: StepId[] = goalsOnly
    ? ["goals"]
    : followUp
      ? ["welcome", "goals", "question", "summary"]
      : ["welcome", "goals", "summary"];
  const step = steps[Math.min(stepIndex, steps.length - 1)] ?? "welcome";
  const isLast = goalsOnly || step === "summary";

  const intent: FirstRunIntent = followUp && (answer === "sell" || answer === "rent") ? answer : null;
  const exploring = !!followUp && answer === "exploring";
  const suggestions = useMemo(
    () => proposeFirstRunActions(plan, goals, intent, exploring),
    [plan, goals, intent, exploring],
  );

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

  function discoveryText(discovery: Discovery): string {
    const vars: Record<string, string | number> = { ...discovery.vars };
    for (const k of ["amount", "low", "high"]) {
      const value = vars[k];
      if (typeof value === "number") vars[k] = money(value);
    }
    if (discovery.systemKeys) {
      vars["systems"] = discovery.systemKeys
        .map((key) =>
          systemLabel(key, record?.physical.timeline.find((item) => item.key === key)?.label ?? key),
        )
        .join(", ");
    }
    return `${t(`fr.disc.${discovery.id}.title`, vars)}. ${t(`fr.disc.${discovery.id}.body`, vars)}`;
  }

  function materialize(suggestion: FirstRunActionSuggestion): PlanItem {
    if (suggestion.kind === "goal") {
      const title = t(`fr.action.${suggestion.id}.title`);
      let vars: Record<string, string> | undefined;
      if (suggestion.id === "rental_cashflow") {
        // Names what is on file and what is missing; never a figure.
        const f = record?.financial;
        const inputs = rentalCashflowInputs(
          f ? { value: f.value.value, taxAmount: f.taxAmount, loanBalance: f.loanBalance, rate: f.rate } : null,
        );
        const list = (ids: typeof inputs.known) => ids.map((id) => t(`fr.cashflow.${id}`)).join(", ");
        vars = {
          known: inputs.known.length
            ? t("fr.cashflow.known", { items: list(inputs.known) })
            : t("fr.cashflow.known_none"),
          missing: list(inputs.missing),
        };
      }
      return {
        key: suggestion.key,
        title,
        why: t(`fr.action.${suggestion.id}.why`, vars),
        horizon: "next90Days",
        costBand: null,
        urgency: "low",
        category: null,
        source: "review",
        actionPath: suggestion.actionPath,
        actionTopic: title,
      };
    }

    const item = suggestion.item;
    if (language === "en") return item;
    if (item.source === "component") {
      const componentKey = item.key.split(":")[1] ?? "";
      const fallback = record?.physical.timeline.find((entry) => entry.key === componentKey)?.label ?? componentKey;
      return {
        ...item,
        title: t("fr.plan.component.title", { system: systemLabel(componentKey, fallback) }),
        why: t("fr.plan.component.why"),
      };
    }
    if (item.source === "seasonal") {
      const taskKey = item.key.split(":")[1] ?? "";
      const labelKey = `care.seasonal.${taskKey}.label`;
      const hintKey = `care.seasonal.${taskKey}.hint`;
      if (labelKey in en && hintKey in en) {
        return { ...item, title: t(labelKey as TranslationKey), why: t(hintKey as TranslationKey) };
      }
    }
    if (item.source === "finding") {
      return { ...item, title: t("fr.plan.finding.title"), why: t("fr.plan.finding.why") };
    }
    if (item.key === "review:value") {
      return { ...item, title: t("fr.plan.review.title"), why: t("fr.plan.review.why") };
    }
    return item;
  }

  const proposedItems = suggestions.map(materialize);
  // Priorities the homeowner already saved are never replaced by a replay.
  const savedKeys = cloud?.selectedKeys ?? [];
  const keepsSaved = savedKeys.length > 0;

  function start() {
    setGoals(savedGoals.goals.filter((goal) => FIRST_RUN_GOAL_OPTIONS.includes(goal)));
    setAnswer(null);
    setStepIndex(0);
    setOpen(true);
  }

  function close(completed: boolean) {
    // Saved to the account: an answer, or a skip that is not asked again by itself.
    // Cancelling a goals-only edit changes nothing.
    if (!goalsOnly && userId && goalsLoaded) {
      void saveGoals(closeGoals(savedGoals, goals, completed, new Date().toISOString())).catch(() => toast.error(t("fr.sum.failed")));
    }
    setOpen(false);
    setStepIndex(0);
  }

  async function finish() {
    setBusy(true);
    try {
      if (goalsOnly) {
        // Editing goals never reopens or completes the walkthrough, and never changes priorities.
        await saveGoals(closeGoals(savedGoals, goals, false, new Date().toISOString()));
        setOpen(false);
        setStepIndex(0);
        return;
      }
      const { items, selectedKeys } = firstRunPlanSave({
        proposed: proposedItems,
        planItems: allItems,
        savedItems: cloud?.items ?? [],
        savedKeys,
      });
      await save({
        data: {
          sourceHash: plan?.sourceHash ?? "first-run-goals",
          language,
          homeCity: record?.property.address ?? null,
          yearBuilt: record?.property.yearBuilt ?? null,
          items,
          ...(selectedKeys ? { selectedKeys } : {}),
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["home-plan-cloud"] });
      close(true);
      // Home, from the top: priorities and maintenance stay one tap away in Care.
      await navigate({ to: "/dashboard" });
      window.scrollTo({ top: 0 });
    } catch {
      toast.error(t(goalsOnly ? "fr.goals.failed" : "fr.sum.failed"));
    } finally {
      setBusy(false);
    }
  }

  function next() {
    if (isLast) return void finish();
    setStepIndex((index) => index + 1);
  }

  // From the account, so finishing on one device hides the button on every device.
  const completed = !!savedGoals.completedAt;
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
      {/* Home offers the walkthrough until completed; SuCasa AI keeps goal editing available. */}
      {goalsLoaded && (goalsOnly || !completed) && (
        <div className="flex justify-end">
          <button
            onClick={start}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary"
          >
            <Compass className="h-3.5 w-3.5 text-primary" /> {t(goalsOnly ? "fr.goals.edit" : "fr.trigger")}
          </button>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 grid grid-cols-[minmax(0,1fr)] place-items-end bg-foreground/40 backdrop-blur-sm sm:place-items-center sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t(goalsOnly ? "fr.goals.edit" : "fr.trigger")}
            className="flex max-h-[92dvh] min-w-0 w-full max-w-full flex-col overflow-hidden rounded-t-3xl border border-border bg-card shadow-elevated sm:max-w-lg sm:rounded-3xl"
          >
            <div className="flex min-w-0 shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-3">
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
            <div className="flex min-w-0 shrink-0 gap-1.5 px-5 pt-3">
              {steps.map((item, index) => (
                <span
                  key={item}
                  className={`h-1 min-w-0 flex-1 rounded-full ${index <= stepIndex ? "bg-action-primary" : "bg-muted"}`}
                />
              ))}
            </div>

            <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 [overflow-wrap:anywhere]">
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
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          {t("fr.welcome.your_home")}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold leading-snug text-sucasa-navy">
                          {p?.address ?? (recordLoading ? t("fr.welcome.loading") : t("fr.welcome.no_address"))}
                        </p>
                      </div>
                    </div>
                    {facts.length > 0 && (
                      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                        {facts.map((fact) => (
                          <div key={fact.label} className="min-w-0">
                            <dt className="text-[11px] text-muted-foreground">{fact.label}</dt>
                            <dd className="truncate text-sm font-semibold tabular-nums">{fact.value}</dd>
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
                    {FIRST_RUN_GOAL_OPTIONS.map((goal) => {
                      const active = goals.includes(goal);
                      return (
                        <button
                          key={goal}
                          aria-pressed={active}
                          onClick={() =>
                            setGoals((current) =>
                              active ? current.filter((item) => item !== goal) : [...current, goal],
                            )
                          }
                          className={`flex min-h-12 min-w-0 items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left text-sm font-medium transition ${
                            active
                              ? "border-action-primary bg-surface-intelligence text-sucasa-navy"
                              : "border-border hover:bg-secondary"
                          }`}
                        >
                          <span className="min-w-0">{t(`fr.goal.${goal}`)}</span>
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

              {step === "question" && followUp && (
                <div>
                  <Say title={t(`fr.conv.${followUp}`)} body={t("fr.conv.move_why")} />
                  <div className="mt-4 grid gap-2">
                    {FIRST_RUN_QUICK_REPLIES[followUp].map((reply) => {
                      const active = answer === reply;
                      return (
                        <button
                          key={reply}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setAnswer(reply as MoveAnswer);
                            setStepIndex((index) => index + 1);
                          }}
                          className={`min-h-12 rounded-2xl border px-4 py-3 text-left text-sm font-medium transition ${
                            active
                              ? "border-action-primary bg-surface-intelligence text-sucasa-navy"
                              : "border-border hover:bg-secondary"
                          }`}
                        >
                          {t(`fr.conv.${reply}` as TranslationKey)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {step === "summary" && (
                <div>
                  <Say
                    title={firstName ? t("fr.sum.title", { name: firstName }) : t("fr.sum.title_noname")}
                    body={goals.length > 0 ? t("fr.sum.body") : t("fr.sum.body_no_goals")}
                  />
                  {goals.length > 0 && (
                    <ul className="mt-4 space-y-2">
                      {goals.slice(0, 4).map((goal) => (
                        <li key={goal} className="flex gap-2.5 text-sm leading-relaxed">
                          <Check className="mt-1 h-4 w-4 shrink-0 text-action-primary" />
                          <span className="min-w-0">{t(`fr.sum.goal.${goal}`)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {exploring && (
                    <p className="mt-3 rounded-xl bg-secondary p-3 text-xs leading-relaxed text-muted-foreground">
                      {t("fr.plan.exploring")}
                    </p>
                  )}

                  <div className="mt-4 rounded-2xl border border-surface-intelligence-border bg-surface-intelligence p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {t("fr.sum.records")}
                    </p>
                    {discoveries.length > 0 ? (
                      <ul className="mt-2 space-y-2">
                        {discoveries.slice(0, 2).map((discovery) => (
                          <li key={discovery.id} className="text-sm leading-relaxed">
                            {discoveryText(discovery)}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm leading-relaxed">{t("fr.disc.none")}</p>
                    )}
                  </div>

                  <div className="mt-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {t("fr.sum.priorities")}
                    </p>
                    {keepsSaved ? (
                      <p className="mt-2 text-sm leading-relaxed">{t("fr.sum.priorities_kept")}</p>
                    ) : (
                      <ol className="mt-2 space-y-1.5">
                        {proposedItems.map((item, index) => (
                          <li key={item.key} className="flex gap-2.5 text-sm leading-snug">
                            <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-semibold text-muted-foreground">
                              {index + 1}
                            </span>
                            <span className="min-w-0 font-medium">{item.title}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                    <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{t("fr.sum.note")}</p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex min-w-0 shrink-0 items-center justify-between gap-3 border-t border-border px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
              <button
                onClick={() => (stepIndex === 0 ? close(false) : setStepIndex((index) => index - 1))}
                disabled={busy}
                className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
              >
                {stepIndex === 0 ? (
                  goalsOnly ? t("common.cancel") : t("fr.skip")
                ) : (
                  <>
                    <ArrowLeft className="h-4 w-4" /> {t("common.back")}
                  </>
                )}
              </button>
              <button
                onClick={next}
                disabled={busy}
                className="inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 whitespace-normal rounded-full bg-action-primary px-5 text-sm font-semibold text-action-primary-foreground disabled:opacity-50 sm:whitespace-nowrap"
              >
                {isLast ? (
                  busy
                    ? t(goalsOnly ? "common.saving" : "fr.plan.activating")
                    : t(goalsOnly ? "fr.goals.save" : "fr.sum.cta")
                ) : step === "question" && !answer ? (
                  t("fr.conv.skip_question")
                ) : (
                  <>
                    {t("common.continue")} <ArrowRight className="h-4 w-4" />
                  </>
                )}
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
