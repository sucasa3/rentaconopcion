import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, Lock } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useHomeIntel } from "@/hooks/use-home-intel";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { BOOLEAN_FACTS, FACT_FIELDS, PERCENT_FACTS, type FactField } from "@/lib/homeowner-facts";
import { saveMyFinancialFact } from "@/lib/homeowner-facts.functions";

export type FinancesStep = "overview" | FactField;

/**
 * The homeowner's value and equity explained, with optional figures of their
 * own. One question at a time; every answer can be changed or removed, and
 * "I'm not sure" or closing saves nothing.
 */
export function HomeFinancesDialog({ step, onClose }: { step: FinancesStep | null; onClose: () => void }) {
  const { t, language } = useLanguage();
  const { intel, reloadSaved } = useHomeIntel();
  const [view, setView] = useState<FinancesStep>("overview");
  const [text, setText] = useState("");
  const saveFn = useServerFn(saveMyFinancialFact);

  const money = intel?.money ?? null;
  const facts = money?.facts ?? {};

  const open = (next: FinancesStep) => {
    const current = next === "overview" ? undefined : facts[next]?.value;
    setText(typeof current === "number" ? String(current) : "");
    setView(next);
  };
  useEffect(() => {
    if (step) open(step);
    // Only the requested entry point resets the view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const save = useMutation({
    mutationFn: (input: { field: FactField; value: number | boolean | null; then?: FinancesStep }) =>
      saveFn({ data: { field: input.field, value: input.value } }),
    onSuccess: async (result, input) => {
      if (!result.ok) {
        toast.error(t(result.reason === "invalid" ? "fin.invalid" : "fin.unavailable"));
        return;
      }
      await reloadSaved();
      toast.success(t(input.value === null ? "fin.removed" : "fin.saved"));
      open(input.then ?? "overview");
    },
    onError: () => toast.error(t("fin.unavailable")),
  });

  const fmt = (n: number | null | undefined) =>
    n == null
      ? "—"
      : new Intl.NumberFormat(language === "es" ? "es-US" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
  const shownFact = (field: FactField): string | null => {
    const value = facts[field]?.value;
    if (value === undefined) return null;
    if (typeof value === "boolean") return t(value ? "fin.yes" : "fin.no");
    return PERCENT_FACTS.includes(field) ? `${value}%` : fmt(value);
  };

  const sale = intel?.sales?.lastSale ?? null;
  const tax = intel?.tax ?? null;
  const saleYear = sale?.date ? new Date(sale.date).getUTCFullYear() : null;
  const realSale =
    sale?.amount != null &&
    saleYear != null &&
    sale.amount >= 20_000 &&
    (money?.value == null || (sale.amount >= money.value * 0.1 && sale.amount <= money.value * 3));
  const terms = money?.amortization ?? null;
  const records: { label: string; value: string; note?: string }[] = [];
  if (realSale) {
    records.push({ label: t("fin.records.sale"), value: t("fin.records.sale_value", { amount: fmt(sale.amount), year: saleYear }) });
    if (money?.value != null && money.valueSource === "records") {
      const change = money.value - (sale.amount as number);
      records.push({ label: t("fin.records.change"), value: `${change >= 0 ? "+" : "−"}${fmt(Math.abs(change))}`, note: t("fin.records.change_note") });
    }
  }
  if (tax?.marketTotal != null) {
    records.push({ label: tax.taxYear ? t("fin.records.county_year", { year: tax.taxYear }) : t("fin.records.county"), value: fmt(tax.marketTotal) });
  }
  if (tax?.taxAmount != null && tax.taxAmount > 0) {
    records.push({
      label: tax.taxYear ? t("fin.records.taxes_year", { year: tax.taxYear }) : t("fin.records.taxes"),
      value: t("fin.records.taxes_value", { amount: fmt(Math.round(tax.taxAmount)), monthly: fmt(Math.round(tax.taxAmount / 12)) }),
    });
  }
  if (money?.rate != null && money.rateSource === "records") {
    records.push({ label: t("fin.records.rate"), value: `${money.rate.toFixed(2)}%` });
  }
  if (terms && money?.balance != null && terms.principal > money.balance) {
    records.push({ label: t("fin.records.paydown"), value: fmt(terms.principal - money.balance), note: t("fin.records.paydown_note") });
  }

  const valueNote = !money || money.value == null
    ? t("fin.value.none")
    : money.valueSource === "homeowner"
      ? money.recordsValue != null
        ? t("fin.value.own_records", { records: fmt(money.recordsValue) })
        : t("fin.value.own")
      : `${t(`fin.value.src.${intel?.value.source ?? "other"}` as TranslationKey)}${intel?.value.confidence === "low" ? ` ${t("fin.value.low")}` : ""}`;

  const equityNote = (() => {
    if (!money) return "";
    if (money.equityState === "paid_off") return t("fin.equity.paid_off");
    if (money.equityState === "if_paid_off") return t("fin.equity.if_paid_off", { amount: fmt(money.conditionalEquity) });
    if (money.equityState === "known") {
      if (money.balanceSource === "homeowner") return t("fin.equity.known_own", { balance: fmt(money.balance) });
      if (money.balanceSource === "amortized" && terms) {
        return t("fin.equity.known_amortized", {
          balance: fmt(money.balance),
          principal: fmt(terms.principal),
          year: new Date(terms.originationDate).getUTCFullYear(),
          rate: terms.ratePct.toFixed(2),
          payments: terms.payments,
        });
      }
      return t("fin.equity.known_reported", { balance: fmt(money.balance) });
    }
    if (money.value == null) return t("fin.equity.need_value");
    return t(money.debtRecord === "unreliable" ? "fin.equity.unreliable" : "fin.equity.unknown");
  })();

  const option = "min-h-12 w-full rounded-2xl border border-border px-4 py-3 text-left text-sm font-medium transition hover:bg-secondary disabled:opacity-50";
  const field = view === "overview" ? null : view;
  const isFlag = field != null && BOOLEAN_FACTS.includes(field);
  const submitNumber = () => {
    if (!field) return;
    const value = Number(text.replace(/[^0-9.]/g, ""));
    if (text.trim() === "" || !Number.isFinite(value)) return void toast.error(t("fin.invalid"));
    save.mutate({ field, value });
  };

  return (
    <Dialog open={step != null} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto" closeLabel={t("biz.common.close")} data-testid="home-finances">
        {view === "overview" || !field ? (
          <>
            <DialogHeader>
              <DialogTitle>{t("fin.title")}</DialogTitle>
              <DialogDescription>{t("fin.subtitle")}</DialogDescription>
            </DialogHeader>

            <section>
              <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                {t(money?.valueSource === "homeowner" ? "dash.money.your_estimate" : "dash.money.value")}
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums text-fin-value" data-testid="fin-value">{fmt(money?.value)}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{valueNote}</p>
              <button type="button" className="mt-1 text-sm font-semibold text-sucasa-orange" onClick={() => open("home_value")}>
                {t(money?.valueSource === "homeowner" ? "fin.value.change" : "fin.value.add")}
              </button>
            </section>

            <section className="border-t border-border pt-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                {t(money?.equityState === "if_paid_off" ? "dash.money.equity_if_paid_off" : "dash.money.equity")}
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums text-fin-equity" data-testid="fin-equity">
                {money?.equityState === "if_paid_off" ? fmt(money.conditionalEquity) : fmt(money?.equity)}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground" data-testid="fin-equity-note">{equityNote}</p>
              <button
                type="button"
                className="mt-1 text-sm font-semibold text-sucasa-orange"
                onClick={() => open(money?.equityState === "if_paid_off" || money?.equityState === "paid_off" ? "paid_off" : "property_debt")}
              >
                {t(
                  money?.equityState === "if_paid_off"
                    ? "dash.money.confirm_paid_off"
                    : money?.balanceSource === "homeowner"
                      ? "fin.equity.change"
                      : money?.equityState === "known"
                        ? "fin.equity.correct"
                        : "dash.money.calculate",
                )}
              </button>
            </section>

            {records.length > 0 && (
              <section className="border-t border-border pt-4" data-testid="fin-records">
                <h3 className="text-sm font-bold text-sucasa-navy">{t("fin.records.title")}</h3>
                <dl className="mt-2 space-y-2">
                  {records.map((row) => (
                    <div key={row.label} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-sm">
                      <dt className="min-w-0 text-muted-foreground">
                        {row.label}
                        {row.note && <span className="block text-xs">{row.note}</span>}
                      </dt>
                      <dd className="text-right font-semibold tabular-nums text-sucasa-navy">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            <section className="border-t border-border pt-4">
              <h3 className="text-sm font-bold text-sucasa-navy">{t("fin.details.title")}</h3>
              <ul className="mt-1 divide-y divide-border">
                {FACT_FIELDS.map((key) => (
                  <li key={key}>
                    <button type="button" onClick={() => open(key)} className="flex min-h-11 w-full items-center gap-3 py-2 text-left text-sm">
                      <span className="min-w-0 flex-1 text-foreground">{t(`fin.field.${key}.label` as TranslationKey)}</span>
                      <span className={`shrink-0 font-semibold ${shownFact(key) ? "text-sucasa-navy" : "text-sucasa-orange"}`}>
                        {shownFact(key) ?? t("fin.details.add")}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-2 flex gap-2 text-xs leading-relaxed text-muted-foreground">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {t("fin.private")}
              </p>
            </section>

            <Link to="/money" className="flex min-h-11 items-center justify-between rounded-2xl bg-secondary px-4 text-sm font-semibold text-sucasa-navy">
              {t("fin.full_details")} <ChevronRight className="h-4 w-4" />
            </Link>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="text-left leading-snug">{t(`fin.field.${field}.question` as TranslationKey)}</DialogTitle>
              <DialogDescription className="text-left">{t(`fin.field.${field}.help` as TranslationKey)}</DialogDescription>
            </DialogHeader>

            {field === "paid_off" ? (
              <div className="grid gap-2">
                <button type="button" className={option} disabled={save.isPending} onClick={() => save.mutate({ field, value: true })}>{t("fin.paid.yes")}</button>
                <button type="button" className={option} disabled={save.isPending} onClick={() => open("property_debt")}>{t("fin.paid.debt")}</button>
                <button type="button" className={option} disabled={save.isPending} onClick={onClose}>{t("fin.paid.unsure")}</button>
              </div>
            ) : isFlag ? (
              <div className="grid gap-2">
                <button type="button" className={option} disabled={save.isPending} onClick={() => save.mutate({ field, value: true })}>{t("fin.yes")}</button>
                <button type="button" className={option} disabled={save.isPending} onClick={() => save.mutate({ field, value: false })}>{t("fin.no")}</button>
              </div>
            ) : (
              <form
                className="grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  submitNumber();
                }}
              >
                <label className="flex items-center gap-2 text-lg font-semibold text-sucasa-navy">
                  {!PERCENT_FACTS.includes(field) && <span aria-hidden>$</span>}
                  <Input
                    autoFocus
                    inputMode="decimal"
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    aria-label={t(`fin.field.${field}.label` as TranslationKey)}
                    className="h-12 text-lg"
                  />
                  {PERCENT_FACTS.includes(field) && <span aria-hidden>%</span>}
                </label>
                <Button type="submit" disabled={save.isPending} className="min-h-11 rounded-full bg-sucasa-orange text-sucasa-orange-foreground hover:bg-sucasa-orange/90">
                  {t("common.save")}
                </Button>
              </form>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" variant="ghost" className="min-h-11 rounded-full" onClick={() => open("overview")}>{t("common.back")}</Button>
              {facts[field] && (
                <Button type="button" variant="ghost" className="min-h-11 rounded-full text-status-risk" disabled={save.isPending} onClick={() => save.mutate({ field, value: null })}>
                  {t("fin.remove")}
                </Button>
              )}
            </div>
            {facts[field] && (
              <p className="text-xs text-muted-foreground">
                {t("fin.confirmed_on", { date: new Date(facts[field]!.confirmedAt).toLocaleDateString(language === "es" ? "es-US" : "en-US") })}
              </p>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
