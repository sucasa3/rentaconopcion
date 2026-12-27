import { Home, TrendingUp, Receipt, RefreshCw, MapPin } from "lucide-react";
import { useState } from "react";

import { useActivityLog } from "@/hooks/use-activity-log";
import { useHomeIntel } from "@/hooks/use-home-intel";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { CompleteAddressCard } from "@/components/complete-address-card";

function fmtMoney(n: number | null): string {
  if (n == null) return "—";
  return `$${Math.round(n).toLocaleString()}`;
}

export function HomeIntelPanel() {
  const { t } = useLanguage();
  const [refreshError, setRefreshError] = useState(false);
  const [editingAddress, setEditingAddress] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const logActivity = useActivityLog();
  const { intel: data, raw, isLoading, isError, refresh } = useHomeIntel();

  if (isLoading) {
    return (
      <div className="rounded-3xl border border-border bg-card p-6 shadow-soft">
        <p className="text-sm text-muted-foreground">{t("hi.loading")}</p>
      </div>
    );
  }

  if (isError || !data) {
    const err = raw && !raw.ok ? raw.error : "Could not load home intelligence.";
    if (err === "incomplete_address") {
      return <CompleteAddressCard />;
    }
    return (
      <div className="rounded-3xl border border-border bg-card p-6 shadow-soft">
        <h2 className="text-base font-semibold">{t("hi.title")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {err === "No address on profile"
            ? t("hi.no_address")
            : t("hi.error")}
        </p>
      </div>
    );
  }

  const { detail, tax, address, staleClasses, budget, value, valueStatus, money } = data;
  const sourceKey: TranslationKey = money?.valueSource === "homeowner" ? "hi.source.own"
    : value.source === "avm" ? "hi.source.avm"
    : value.source === "assessed" ? "hi.source.assessed"
    : value.source === "sale" ? "hi.source.sale"
    : value.source === "mortgage" ? "hi.source.mortgage" : "hi.source.other";


  return (
    <div className="rounded-3xl border border-border bg-card p-6 shadow-soft">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{t("hi.title")}</h2>
          <button
            onClick={() => setEditingAddress((v) => !v)}
            className="flex max-w-full items-center gap-1 truncate text-xs text-muted-foreground underline-offset-2 hover:underline"
          >
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="truncate">{address}</span>
          </button>
        </div>
        <button
          onClick={async () => {
            logActivity("value_refreshed");
            setRefreshing(true);
            setRefreshError(false);
            try { await refresh(); } catch { setRefreshError(true); } finally { setRefreshing(false); }
          }}
          disabled={refreshing}
          className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-medium hover:bg-secondary disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`} /> {t("hi.refresh")}
        </button>
      </div>

      {refreshError && <p role="alert" className="mt-2 text-sm">{t("hi.refresh_error")}</p>}

      {editingAddress && (
        <div className="mt-4">
          <CompleteAddressCard compact mode="edit" />
        </div>
      )}

      {value.value == null && (
        <p className="mt-4 rounded-2xl border border-border bg-secondary/40 px-4 py-3 text-xs text-muted-foreground">
          {t(`value.status.${valueStatus === "resolved" ? "no_coverage" : valueStatus}` as TranslationKey)}
        </p>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <IntelCard
          icon={TrendingUp}
          label={t("hi.value")}
          primary={fmtMoney(value.value)}
          secondary={
            value.value != null && value.low != null && value.high != null
              ? `${fmtMoney(value.low)} – ${fmtMoney(value.high)}`
              : value.value != null ? t(sourceKey) : t("money.stat.no_valuation")
          }
          stale={staleClasses.includes("avm")}
        />



        <IntelCard
          icon={Home}
          label={t("hi.property")}
          primary={
            detail?.sqft != null ? t("hi.size", { sqft: detail.sqft.toLocaleString() }) : "—"
          }
          secondary={
            detail
              ? `${t("hi.rooms", { beds: detail.beds ?? "?", baths: detail.baths ?? "?" })}${
                  detail.yearBuilt ? ` · ${detail.yearBuilt}` : ""
                }`
              : "—"
          }
          stale={staleClasses.includes("detail")}
        />
        <IntelCard
          icon={Receipt}
          label={t("hi.tax")}
          primary={fmtMoney(tax?.assessedTotal ?? null)}
          secondary={
            tax?.taxAmount != null
              ? `${t("hi.tax_year", { amount: fmtMoney(tax.taxAmount) })}${tax.taxYear ? ` (${tax.taxYear})` : ""}`
              : "—"
          }
          stale={staleClasses.includes("tax")}
        />
      </div>

      {value.value != null && (
        <p className="mt-3 rounded-2xl border border-border bg-secondary/40 px-4 py-3 text-[11px] text-muted-foreground">
          {money?.valueSource === "homeowner" ? t("hi.note.own")
            : value.source === "assessed" ? t("hi.note.assessed", { amount: fmtMoney(tax?.marketTotal ?? tax?.assessedTotal ?? null) })
            : t("hi.note.records")}
          {value.confidence === "low" && <> {t("hi.low")}</>}
        </p>
      )}



      {budget?.cacheOnly && (
        <p className="mt-3 text-[11px] text-muted-foreground">
          {t("hi.budget")}
        </p>
      )}
    </div>
  );
}

function IntelCard({
  icon: Icon,
  label,
  primary,
  secondary,
  stale,
}: {
  icon: typeof Home;
  label: string;
  primary: string;
  secondary: string;
  stale?: boolean;
}) {
  const { t } = useLanguage();
  return (
    <div className="rounded-2xl border border-border p-4">
      <div className="flex items-center justify-between">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-primary/10 text-primary">
          <Icon className="h-4 w-4" />
        </span>
        {stale && (
          <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            {t("hi.cached")}
          </span>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tracking-tight">{primary}</p>
      <p className="text-xs text-muted-foreground">{secondary}</p>
    </div>
  );
}
