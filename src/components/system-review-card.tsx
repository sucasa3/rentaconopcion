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
import { buildMaintenanceTimeline } from "@/lib/maintenance-rules";
import { reviewCase, reviewOrder, reviewOutcome, type ReviewAnswer } from "@/lib/system-review";

/**
 * One system at a time, from the same cached Home Record the Care list uses.
 * Only an explicit year is saved (through the existing versioned save); every
 * other answer just moves on.
 */
export function SystemReviewCard({ start, onClose }: { start: string; onClose: () => void }) {
  const { t, language } = useLanguage();
  const qc = useQueryClient();
  const { intel, isLoading } = useHomeIntel();
  const fetchLog = useServerFn(getMyComponentServiceLog);
  const fetchState = useServerFn(getMyHomeSystemState);
  const save = useServerFn(logComponentService);
  const { data: serviceLog, isLoading: logLoading } = useQuery({
    queryKey: ["component-service-log"],
    queryFn: () => fetchLog(undefined),
    staleTime: 60_000,
  });
  const { data: sysState } = useQuery({
    queryKey: ["home-system-state"],
    queryFn: () => fetchState(),
    staleTime: 0,
  });

  const [order] = useState(() => reviewOrder(start));
  const [step, setStep] = useState(0);
  const [askYear, setAskYear] = useState(false);
  const [year, setYear] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    // "nearest" keeps the priorities above on screen where they fit.
    if (!isLoading) ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [isLoading]);

  const yearBuilt = intel?.detail?.yearBuilt ?? null;
  const permitEvents = intel?.permits?.events ?? [];
  const items =
    yearBuilt || permitEvents.length > 0
      ? buildMaintenanceTimeline(yearBuilt, permitEvents, new Date(), serviceLog ?? [])
      : [];
  const queue = order.filter((key) => items.some((i) => i.key === key));
  const item = items.find((i) => i.key === queue[step]) ?? null;
  const nowYear = new Date().getFullYear();

  const next = () => {
    setAskYear(false);
    setYear("");
    setError(null);
    setStep((s) => s + 1);
  };

  const answer = async (choice: ReviewAnswer) => {
    if (!item) return;
    const label = t(`care.system.${item.key}` as TranslationKey);
    const outcome = reviewOutcome(item, choice, year.trim() ? Number(year) : null, nowYear);
    if (outcome.kind === "invalid") {
      setError(t(outcome.reason === "after" ? "sr.year.after" : "sr.year.invalid", { year: outcome.year }));
      return;
    }
    if (outcome.kind === "same") {
      toast(t("sr.same", { label, year: outcome.year }));
      next();
      return;
    }
    if (outcome.kind === "none") {
      if (choice !== "skip") toast(t(choice === "not_sure" ? "sr.unsure_kept" : "sr.current_kept", { label }));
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
      // Status, score and plan all read these; refreshing them updates every surface.
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["component-service-log"] }),
        qc.invalidateQueries({ queryKey: ["home-system-state"] }),
        qc.invalidateQueries({ queryKey: ["home-plan-cloud"] }),
      ]);
      toast.success(t("sr.saved", { label, year: outcome.data.installedYear }));
      next();
    } catch {
      toast.error(t("hs.save_failed"));
    } finally {
      setBusy(false);
    }
  };

  const kind = item ? reviewCase(item) : null;
  const showYear = kind === "unknown" || askYear;
  const permitDate = item?.permit?.date
    ? new Date(`${item.permit.date.slice(0, 10)}T12:00:00`).toLocaleDateString(language === "es" ? "es-US" : "en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;

  return (
    <section
      ref={ref}
      id="system-review"
      aria-label={t("sr.title")}
      className="rounded-3xl border border-primary/30 bg-card p-4 shadow-soft sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <ClipboardCheck className="h-5 w-5 shrink-0 text-primary" />
          <h2 className="truncate text-base font-semibold">{t("sr.title")}</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("sr.close")}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {isLoading || logLoading ? (
        <p className="mt-3 text-sm text-muted-foreground">{t("care.loading")}</p>
      ) : queue.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{t("sr.none")}</p>
      ) : !item || !kind ? (
        <div className="mt-3 space-y-3">
          <p className="font-semibold">{t("sr.done.title")}</p>
          <p className="text-sm text-muted-foreground">{t("sr.done.body")}</p>
          <Button onClick={onClose}>{t("sr.close")}</Button>
        </div>
      ) : (
        <div className="mt-3 space-y-3" data-testid="system-review-step">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("sr.progress", { n: step + 1, total: queue.length })}
          </p>
          <h3 className="text-lg font-bold">{t(`care.system.${item.key}` as TranslationKey)}</h3>

          <div className="rounded-2xl bg-secondary p-3 text-sm">
            {kind === "unknown" && <p>{t("sr.unknown.fact")}</p>}
            {kind === "permit" && (
              <>
                <p className="font-medium">
                  {t("sr.permit.fact", {
                    date: permitDate ?? t("sr.permit.no_date"),
                    scope: item.permit?.scope?.trim() || t("sr.permit.no_scope"),
                  })}
                </p>
                <p className="mt-1 text-muted-foreground">{t("sr.permit.note")}</p>
              </>
            )}
            {kind === "logged" && (
              <p>{t(item.approximate ? "sr.logged.fact_approx" : "sr.logged.fact", { year: item.installedYear })}</p>
            )}
          </div>

          <p className="text-sm font-semibold">
            {t(kind === "unknown" ? "sr.unknown.ask" : kind === "permit" ? "sr.permit.ask" : "sr.logged.ask")}
          </p>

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
                  placeholder={String(nowYear - 5)}
                  aria-invalid={!!error}
                  aria-describedby="sr-year-hint"
                />
                <Button onClick={() => answer("replaced")} disabled={busy || !sysState || year.length !== 4}>
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {t("sr.year.save")}
                </Button>
              </div>
              <p id="sr-year-hint" className={`text-xs ${error ? "text-destructive" : "text-muted-foreground"}`}>
                {error ?? t("sr.year.hint")}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {kind !== "unknown" && (
              <Button variant="outline" onClick={() => answer("still_current")} disabled={busy}>
                {t("sr.a.current")}
              </Button>
            )}
            {kind !== "unknown" && !askYear && (
              <Button variant="outline" onClick={() => setAskYear(true)} disabled={busy}>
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
