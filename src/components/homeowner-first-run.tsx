import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Compass, MapPin, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SystemReviewCard } from "@/components/system-review-card";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { en } from "@/lib/i18n/en";
import type { HomeRecord } from "@/lib/home-record";
import { buildHomePlan, type PlanItem } from "@/lib/home-plan";
import { getHomePlanCloud, saveHomePlan } from "@/lib/home-plan.functions";
import { FIRST_RUN_GOAL_OPTIONS, type FirstRunGoal } from "@/lib/first-run";
import {
  firstRunPlanSave,
  proposeFirstRunActions,
  rentalCashflowInputs,
  type FirstRunActionSuggestion,
} from "@/lib/first-run-actions";
import { closeGoals, shouldInviteGoals } from "@/lib/homeowner-goals";
import { useHomeownerGoals } from "@/hooks/use-homeowner-goals";

/** Short, deterministic SuCasa AI welcome. Existing private saves; no model calls. */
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
  goalsOnly?: boolean;
}) {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"goals" | "check" | "systems">("goals");
  const [goals, setGoals] = useState<FirstRunGoal[]>([]);
  const [busy, setBusy] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const saving = useRef(false);
  const invited = useRef(false);
  const fetchCloud = useServerFn(getHomePlanCloud);
  const { data: cloud } = useQuery({
    queryKey: ["home-plan-cloud"],
    queryFn: () => fetchCloud(undefined),
    staleTime: 60_000,
    enabled: !!userId,
  });
  const save = useServerFn(saveHomePlan);
  const { goals: savedGoals, loaded: goalsLoaded, save: saveGoals } = useHomeownerGoals(userId);
  const invite =
    !goalsOnly &&
    !!userId &&
    !!cloud &&
    goalsLoaded &&
    shouldInviteGoals(savedGoals, cloud.sourceHash !== null);
  useEffect(() => {
    if (invite && !invited.current) {
      invited.current = true;
      setOpen(true);
    }
  }, [invite]);
  const plan = useMemo(
    () => (record ? buildHomePlan(record, new Date(), serviceLog ?? []) : null),
    [record, serviceLog],
  );
  const allItems = plan ? [...plan.next90Days, ...plan.next12Months, ...plan.next3to5Years] : [];
  const suggestions = useMemo(
    () => proposeFirstRunActions(plan, goals, null, goals.includes("explore_options")),
    [plan, goals],
  );
  const systemLabel = (key: string, fallback: string) => {
    const k = `care.system.${key}`;
    return k in en ? t(k as TranslationKey) : fallback;
  };
  function materialize(suggestion: FirstRunActionSuggestion): PlanItem {
    if (suggestion.kind === "goal") {
      const title = t(`fr.action.${suggestion.id}.title`);
      let vars: Record<string, string> | undefined;
      if (suggestion.id === "rental_cashflow") {
        // Names what is on file and what is missing; never a figure.
        const f = record?.financial;
        const inputs = rentalCashflowInputs(
          f
            ? {
                value: f.value.value,
                taxAmount: f.taxAmount,
                loanBalance: f.loanBalance,
                rate: f.rate,
              }
            : null,
        );
        const list = (ids: typeof inputs.known) =>
          ids.map((id) => t(`fr.cashflow.${id}`)).join(", ");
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
      const fallback =
        record?.physical.timeline.find((entry) => entry.key === componentKey)?.label ??
        componentKey;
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
  function start() {
    setGoals(savedGoals.goals);
    setStep("goals");
    setOpen(true);
  }
  async function close() {
    if (saving.current || reviewBusy) return;
    if (goalsOnly) {
      setOpen(false);
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      await saveGoals(closeGoals(savedGoals, goals, false, new Date().toISOString()));
      setOpen(false);
    } catch {
      toast.error(t("fr.goals.failed"));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function finish() {
    if (saving.current || reviewBusy) return;
    saving.current = true;
    setBusy(true);
    try {
      if (!goalsOnly) {
        const { items, selectedKeys } = firstRunPlanSave({
          proposed: proposedItems,
          planItems: allItems,
          savedItems: cloud?.items ?? [],
          savedKeys: cloud?.selectedKeys ?? [],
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
      }
      // Await the account save: a failure keeps the dialog open for a retry.
      await saveGoals(closeGoals(savedGoals, goals, !goalsOnly, new Date().toISOString()));
      setOpen(false);
      if (!goalsOnly) {
        await navigate({ to: "/dashboard" });
        window.scrollTo({ top: 0 });
      }
    } catch {
      toast.error(t(goalsOnly ? "fr.goals.failed" : "fr.sum.failed"));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const completed = !!savedGoals.completedAt;
  return (
    <>
      {goalsLoaded && (goalsOnly || !completed) && (
        <div className="flex justify-end">
          <button
            onClick={start}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary"
          >
            <Compass className="h-3.5 w-3.5 text-primary" />
            {t(goalsOnly ? "fr.goals.edit" : "fr.trigger")}
          </button>
        </div>
      )}
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!value) void close();
        }}
      >
        <DialogContent
          closeLabel={t("fr.close")}
          className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-md flex-col gap-4 overflow-y-auto rounded-3xl p-5"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogTitle className="flex items-center gap-2 pr-7 text-base text-sucasa-navy">
            <Sparkles className="h-5 w-5 text-sucasa-orange" />
            SuCasa AI
          </DialogTitle>
          <DialogDescription className="sr-only">{t("qw.description")}</DialogDescription>
          <fieldset disabled={busy} className="min-w-0 space-y-4 disabled:opacity-60">
            {step === "goals" && (
              <>
                {!goalsOnly && (
                  <>
                    <h2 className="text-xl font-semibold leading-tight text-sucasa-navy">
                      {firstName ? t("qw.hello", { name: firstName }) : t("qw.hello_noname")}
                    </h2>
                    <div className="flex items-start gap-2 rounded-2xl bg-secondary/50 p-3 text-sm">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
                      <div className="min-w-0">
                        <p className="break-words font-medium">
                          {record?.property.address ??
                            t(recordLoading ? "fr.welcome.loading" : "qw.no_address")}
                        </p>
                        <Link
                          to="/account"
                          onClick={() => setOpen(false)}
                          className="mt-1 inline-block py-1 text-xs underline"
                        >
                          {t("qw.edit_address")}
                        </Link>
                      </div>
                    </div>
                  </>
                )}
                {!goalsOnly && (
                  <div className="rounded-2xl border border-border p-3 text-sm" data-testid="welcome-discovery">
                    <p className="font-semibold text-sucasa-navy">{language === "es" ? "Esto es lo que encontramos" : "Here is what we found"}</p>
                    {recordLoading ? (
                      <p className="mt-1 text-muted-foreground" role="status">{language === "es" ? "Buscando datos de tu propiedad…" : "Looking up your property records…"}</p>
                    ) : (
                      <ul className="mt-2 space-y-1 text-muted-foreground">
                        {record?.property.yearBuilt != null && record.property.yearBuilt > 0 && (
                          <li>{language === "es" ? "Año de construcción registrado: " : "Recorded year built: "}{record.property.yearBuilt}</li>
                        )}
                        {record?.property.sqft != null && record.property.sqft > 0 && (
                          <li>{language === "es" ? "Superficie registrada: " : "Recorded living area: "}{new Intl.NumberFormat(language === "es" ? "es-US" : "en-US").format(record.property.sqft)} {language === "es" ? "pies²" : "sq ft"}</li>
                        )}
                        {record?.physical.permits.length ? (
                          <li>{language === "es" ? "Permisos encontrados: " : "Permit records found: "}{record.physical.permits.length}</li>
                        ) : null}
                        <li>{language === "es" ? "Puedes explorar el valor de tu casa, posibles ahorros y consejos de mantenimiento sin completar más preguntas." : "Explore your home value, potential savings and preventive care without answering more questions."}</li>
                      </ul>
                    )}
                  </div>
                )}
                <h3 className="font-semibold">{t(goalsOnly ? "fr.goals.title" : "qw.goal")}</h3>
                <div className="grid grid-cols-2 gap-2">
                  {FIRST_RUN_GOAL_OPTIONS.map((goal) => {
                    const active = goals.includes(goal);
                    return (
                      <button
                        type="button"
                        key={goal}
                        aria-pressed={active}
                        onClick={() => {
                          if (goalsOnly)
                            setGoals((current) =>
                              active ? current.filter((g) => g !== goal) : [...current, goal],
                            );
                          else {
                            setGoals([goal]);
                            setStep("check");
                          }
                        }}
                        className={`flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-left text-sm font-medium ${active ? "border-action-primary bg-surface-intelligence" : "border-border hover:bg-secondary"}`}
                      >
                        {t(`qw.goal.${goal}` as TranslationKey)}
                        {active && <Check className="h-4 w-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                {goalsOnly ? (
                  <Button className="w-full" onClick={() => void finish()}>
                    {t(busy ? "common.saving" : "fr.goals.save")}
                  </Button>
                ) : (
                  <Button variant="ghost" className="w-full" onClick={() => void finish()}>
                    {t("qw.show_home")}
                  </Button>
                )}
              </>
            )}
            {step === "check" && (
              <>
                <h2 className="text-xl font-semibold text-sucasa-navy">{t("qw.check_title")}</h2>
                <p className="text-sm text-muted-foreground">{t("qw.check_body")}</p>
                <Button className="w-full min-h-11" onClick={() => setStep("systems")}>
                  {t("qw.check_yes")}
                </Button>
                <Button variant="ghost" className="w-full min-h-11" onClick={() => void finish()}>
                  {t(busy ? "common.saving" : "qw.show_home")}
                </Button>
                <button
                  type="button"
                  onClick={() => setStep("goals")}
                  className="min-h-11 text-sm text-muted-foreground underline"
                >
                  {t("qw.change_goal")}
                </button>
              </>
            )}
            {step === "systems" && (
              <SystemReviewCard
                start="all"
                compact
                onBusyChange={setReviewBusy}
                onClose={() => void finish()}
              />
            )}
          </fieldset>
        </DialogContent>
      </Dialog>
    </>
  );
}
