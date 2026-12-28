import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ClipboardCheck, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useHomeIntel } from "@/hooks/use-home-intel";
import {
  getMyComponentServiceLog,
  getMyHomeSystemState,
  logComponentService,
} from "@/lib/home-maintenance.functions";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { buildMaintenanceTimeline, buildUnknownSystemItem } from "@/lib/maintenance-rules";
import { PRIMARY_SYSTEMS } from "@/lib/home-score";
import { reviewCase, reviewCompletion, reviewOutcome, reviewQueue, type ReviewAnswer } from "@/lib/system-review";
import { getMySystemUnknowns, setSystemUnknown } from "@/lib/system-unknowns.functions";

/**
 * One system at a time, from the same cached Home Record the Care list uses.
 * Confirmations are saved as "confirmed" and an actual replacement as "replaced",
 * both through the existing versioned save; "Not sure" and Skip just move on.
 */
export function SystemReviewCard({
  start,
  onClose,
  compact = false,
  onBusyChange,
}: {
  start: string;
  onClose: () => void;
  compact?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { t, language } = useLanguage();
  const qc = useQueryClient();
  const { intel, isLoading } = useHomeIntel();
  const fetchLog = useServerFn(getMyComponentServiceLog);
  const fetchState = useServerFn(getMyHomeSystemState);
  const save = useServerFn(logComponentService);
  const fetchUnknowns = useServerFn(getMySystemUnknowns);
  const saveUnknown = useServerFn(setSystemUnknown);
  // "I don't know" answers already saved to the account: those systems are not asked again.
  const {
    data: unknowns,
    isPending: unknownsLoading,
    isError: unknownsError,
  } = useQuery({
    queryKey: ["system-unknowns"],
    queryFn: () => fetchUnknowns(),
    staleTime: 60_000,
  });
  const {
    data: serviceLog,
    isLoading: logLoading,
    isError: logError,
  } = useQuery({
    queryKey: ["component-service-log"],
    queryFn: () => fetchLog(undefined),
    staleTime: 60_000,
  });
  const { data: sysState, isError: stateError } = useQuery({
    queryKey: ["home-system-state"],
    queryFn: () => fetchState(),
    staleTime: 0,
  });

  const [step, setStep] = useState(0);
  // Which answer the year field saves; null hides it (except for an unknown system).
  const [mode, setMode] = useState<"confirm_year" | "replaced" | null>(null);
  // Set after "Still current" on a permit: the permit year still has to be confirmed.
  const [permitYear, setPermitYear] = useState<number | null>(null);
  // Fixed once loaded, so a system confirmed in this pass does not shift the steps.
  const frozen = useRef<string[] | null>(null);
  const [year, setYear] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [deferred, setDeferred] = useState(0);
  const [unknownCount, setUnknownCount] = useState(0);
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    // Every entry path brings the existing review above lengthy saved priorities.
    if (!compact && !isLoading && !logLoading)
      ref.current?.scrollIntoView({ behavior: "instant", block: "start" });
  }, [compact, isLoading, logLoading]);

  const yearBuilt = intel?.detail?.yearBuilt ?? null;
  const permitEvents = intel?.permits?.events ?? [];
  const timeline = buildMaintenanceTimeline(yearBuilt, permitEvents, new Date(), serviceLog ?? []);
  // Presentation-only unknowns allow the same four questions even without property records.
  // They are never passed into the score or persisted as dates.
  const items = [...timeline];
  for (const key of PRIMARY_SYSTEMS) {
    if (!items.some((item) => item.key === key)) {
      const unknown = buildUnknownSystemItem(key);
      if (unknown) items.push(unknown);
    }
  }
  if (
    !frozen.current &&
    !isLoading &&
    !logLoading &&
    !unknownsLoading &&
    !unknownsError &&
    !logError &&
    items.length > 0
  )
    frozen.current = reviewQueue(start, items, unknowns ?? []);
  const queue = frozen.current ?? [];
  const item = items.find((i) => i.key === queue[step]) ?? null;
  const nowYear = new Date().getFullYear();

  const next = () => {
    setMode(null);
    setPermitYear(null);
    setYear("");
    setError(null);
    setStep((s) => s + 1);
  };

  const answer = async (choice: ReviewAnswer, givenYear?: number) => {
    if (!item) return;
    const label = t(`care.system.${item.key}` as TranslationKey);
    const prior = item.logId ? ((serviceLog ?? []).find((e) => e.id === item.logId) ?? null) : null;
    const outcome = reviewOutcome(
      item,
      choice,
      givenYear ?? (year.trim() ? Number(year) : null),
      nowYear,
      prior,
    );
    if (outcome.kind === "invalid") {
      setError(
        t(outcome.reason === "after" ? "sr.year.after" : "sr.year.invalid", { year: outcome.year }),
      );
      return;
    }
    if (outcome.kind === "ask_year") {
      if (outcome.suggested != null) setPermitYear(outcome.suggested);
      else setMode("confirm_year");
      return;
    }
    if (outcome.kind === "same") {
      toast(t("sr.already", { label }));
      next();
      return;
    }
    if (outcome.kind === "none") {
      // "I don't know" is saved for this system of this home, so it is not asked again.
      // Whatever is on record (a permit, an approximate year) stays as it is, unconfirmed.
      if (choice === "not_sure" && !item.confirmed) {
        setBusy(true);
        try {
          await saveUnknown({ data: { componentKey: item.key, unknown: true } });
          await qc.invalidateQueries({ queryKey: ["system-unknowns"] });
          setUnknownCount((n) => n + 1);
          setFeedback(t("qw.answer_unknown", { label }));
          if (!compact) toast.success(t("sr.unknown_saved", { label }));
          next();
        } catch {
          toast.error(t("hs.save_failed"));
        } finally {
          setBusy(false);
        }
        return;
      }
      if (choice === "skip") setDeferred((n) => n + 1);
      if (choice === "not_sure") toast(t("sr.unsure_kept", { label }));
      next();
      return;
    }
    setBusy(true);
    try {
      const res = await save({
        data: { ...outcome.data, expectedVersion: sysState?.versions[item.key] ?? 0 },
      });
      if (!res.ok) {
        toast.error(t(res.code === "conflict" ? "hs.conflict" : "hs.save_failed"));
        await qc.invalidateQueries({ queryKey: ["home-system-state"] });
        return;
      }
      // An answer replaces an earlier "I don't know" for this system.
      if ((unknowns ?? []).includes(item.key)) {
        await saveUnknown({ data: { componentKey: item.key, unknown: false } }).catch(
          () => { toast.error(t("qw.unknown_clear_failed")); },
        );
      }
      // Status, score and plan all read these; refreshing them updates every surface.
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["system-unknowns"] }),
        qc.invalidateQueries({ queryKey: ["component-service-log"] }),
        qc.invalidateQueries({ queryKey: ["home-system-state"] }),
        qc.invalidateQueries({ queryKey: ["home-plan-cloud"] }),
      ]);
      setFeedback(t("qw.answer_saved", { label }));
      if (!compact)
        toast.success(
          choice === "still_current"
            ? t("sr.confirmed_current", { label })
            : t(outcome.data.action === "confirmed" ? "sr.confirmed" : "sr.saved", {
                label,
                year: outcome.data.installedYear ?? item.installedYear,
              }),
        );
      next();
    } catch {
      toast.error(t("hs.save_failed"));
    } finally {
      setBusy(false);
    }
  };

  const completion = reviewCompletion(deferred, unknownCount + (unknowns ?? []).length);
  const kind = item ? reviewCase(item) : null;
  const suggestedYear =
    permitYear ??
    (compact && kind === "permit" && mode === null && item?.permit?.date
      ? item.installedYear
      : null);
  const showYear = kind === "unknown" || mode !== null;
  const yearAnswer: ReviewAnswer = mode ?? "confirm_year";
  const permitDate = item?.permit?.date
    ? new Date(`${item.permit.date.slice(0, 10)}T12:00:00`).toLocaleDateString(
        language === "es" ? "es-US" : "en-US",
        {
          year: "numeric",
          month: "short",
          day: "numeric",
        },
      )
    : null;

  return (
    <section
      ref={ref}
      id="system-review"
      aria-label={t("sr.title")}
      className={
        compact
          ? "min-w-0"
          : "scroll-mt-24 rounded-3xl border border-primary/30 bg-card p-4 shadow-soft sm:p-6"
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <ClipboardCheck className="h-5 w-5 shrink-0 text-primary" />
          <h2 className="truncate text-base font-semibold">{t("sr.title")}</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label={t("sr.close")}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {feedback && <p role="status" className="mt-2 text-sm text-primary">{feedback}</p>}

      {unknownsError || logError || stateError ? (
        <div role="alert" className="mt-3 space-y-3">
          <p>{t("qw.check_error")}</p>
          <Button onClick={onClose}>{t("qw.show_home")}</Button>
        </div>
      ) : isLoading || logLoading || unknownsLoading ? (
        <p className="mt-3 text-sm text-muted-foreground">{t("care.loading")}</p>
      ) : items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{t("sr.none")}</p>
      ) : !item || !kind ? (
        <div className="mt-3 space-y-3">
          <p className="font-semibold">
            {t(compact ? completion.title : queue.length === 0 ? "sr.done.none_left" : "sr.done.title")}
          </p>
          <p className="text-sm text-muted-foreground">{t(compact ? completion.body : "sr.done.body")}</p>
          <Button onClick={onClose}>{t(compact ? "qw.show_home" : "sr.close")}</Button>
        </div>
      ) : (
        <div className="mt-3 space-y-3" data-testid="system-review-step">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("sr.progress", { n: step + 1, total: queue.length })}
          </p>
          <h3 className="text-lg font-bold">{t(`care.system.${item.key}` as TranslationKey)}</h3>

          <div
            className={
              compact ? "text-sm text-muted-foreground" : "rounded-2xl bg-secondary p-3 text-sm"
            }
          >
            {kind === "unknown" && <p>{t("sr.unknown.fact")}</p>}
            {kind === "permit" && (
              <>
                <p className="font-medium">
                  {t("sr.permit.fact", {
                    date: permitDate ?? t("sr.permit.no_date"),
                    scope: item.permit?.scope?.trim() || t("sr.permit.no_scope"),
                  })}
                </p>
                {!compact && <p className="mt-1 text-muted-foreground">{t("sr.permit.note")}</p>}
              </>
            )}
            {kind === "logged" && (
              <p>
                {t(item.approximate ? "sr.logged.fact_approx" : "sr.logged.fact", {
                  year: item.installedYear,
                })}
              </p>
            )}
            {(unknowns ?? []).includes(item.key) && !item.confirmed && (
              <p className="mt-1 text-muted-foreground" data-testid="system-review-prior">
                {t("sr.unknown.prior")}
              </p>
            )}
          </div>

          <p className="text-sm font-semibold">
            {suggestedYear != null
              ? t("sr.permit.year_ask", { year: suggestedYear! })
              : t(
                  kind === "unknown"
                    ? "sr.unknown.ask"
                    : kind === "permit"
                      ? "sr.permit.ask"
                      : "sr.logged.ask",
                )}
          </p>

          {suggestedYear != null && (
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <Button
                onClick={() => answer("confirm_year", suggestedYear!)}
                disabled={busy || !sysState}
              >
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t("sr.permit.year_yes", { year: suggestedYear! })}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setPermitYear(null);
                  setMode("confirm_year");
                }}
                disabled={busy}
              >
                {t("sr.permit.year_other")}
              </Button>
            </div>
          )}

          {showYear && (
            <div className="space-y-1.5">
              <Label htmlFor="sr-year">{t("sr.year.label")}</Label>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <Input
                  id="sr-year"
                  inputMode="numeric"
                  maxLength={4}
                  value={year}
                  onChange={(e) => {
                    setYear(e.target.value.replace(/\D/g, ""));
                    setError(null);
                  }}
                  placeholder={t("qw.year_placeholder")}
                  aria-invalid={!!error}
                  aria-describedby="sr-year-hint"
                />
                <Button
                  onClick={() => answer(yearAnswer)}
                  disabled={busy || !sysState || year.length !== 4}
                >
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {t("sr.year.save")}
                </Button>
              </div>
              <p
                id="sr-year-hint"
                className={`text-xs ${error ? "text-destructive" : "text-muted-foreground"}`}
              >
                {error ?? t("sr.year.hint")}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {kind !== "unknown" && suggestedYear == null && mode === null && (
              <Button
                variant="outline"
                onClick={() => answer("still_current")}
                disabled={busy || !sysState}
              >
                {t("sr.a.current")}
              </Button>
            )}
            {kind !== "unknown" && suggestedYear == null && mode === null && (
              <Button variant="outline" onClick={() => setMode("replaced")} disabled={busy}>
                {t("sr.a.replaced")}
              </Button>
            )}
            <Button variant="outline" onClick={() => answer("not_sure")} disabled={busy}>
              {t("sr.a.unsure")}
            </Button>
            <Button variant="ghost" onClick={() => answer("skip")} disabled={busy}>
              {t("sr.a.skip")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
