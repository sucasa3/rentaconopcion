import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { getPortfolio, enrichPortfolioFromAttom } from "@/lib/lender.functions";
import { EnrichmentQueueStrip } from "@/components/enrichment-queue-strip";
import { OwnerGroups } from "@/components/owner-groups";
import { CopilotSearch } from "@/components/copilot-search";
import { OpportunityCard, PersonCard, PriorityCard, StatusPill } from "@/components/ui-kit";
import { useIsMobile } from "@/hooks/use-mobile";
import { LenderBriefDialog } from "@/components/lender-brief";
import { ComparisonRate } from "@/components/comparison-rate";
import { useT } from "@/lib/i18n";
import type { TranslationKey } from "@/lib/i18n/en";
import { cn } from "@/lib/utils";
import { HomeownerAssignment } from "@/components/homeowner-assignment";
import { ContactOnlyList, RosterResultCount } from "@/components/contact-only-list";
import { rosterResults } from "@/lib/staged-contacts";


import {
  Upload,
  Lock,
  CheckCircle2,
  TrendingDown,
  Search,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Loader2,
  Mail,
  Phone,
  X,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/lender/portfolio/$id/")({
  head: () => ({ meta: [
    { title: "Homeowners and team assignment — SuCasa Lender" },
    { name: "description", content: "Review your homeowner relationships and explicitly assign selected leads to your branch team." },
    { property: "og:title", content: "Homeowners and team assignment — SuCasa Lender" },
    { property: "og:description", content: "Manage your client book and branch assignments with existing permissions preserved." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  validateSearch: (s: Record<string, unknown>): { status?: "activated"; client?: string } => ({
    ...(s.status === "activated" ? { status: "activated" as const } : {}),
    ...(typeof s.client === "string" ? { client: s.client } : {}),
  }),
  component: PortfolioDetail,
});




function money(cents: number | null | undefined) {
  if (cents == null) return "—";
  return `$${Math.round(cents / 100).toLocaleString()}`;
}
function moneyCompact(cents: number | null | undefined) {
  if (cents == null) return "—";
  const n = cents / 100;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${Math.round(n / 1_000)}k`;
  return `$${Math.round(n).toLocaleString()}`;
}

type Segment = "all" | "refi-ready" | "rate-and-term" | "cash-out" | "watchlist";

const SEGMENT_TONE: Record<Exclude<Segment, "all">, string> = {
  "refi-ready": "bg-primary/10 text-primary border-primary/30",
  "rate-and-term": "bg-growth/10 text-growth border-growth/30",
  "cash-out": "bg-status-attention/10 text-status-attention border-status-attention/30",
  watchlist: "bg-secondary text-muted-foreground border-border",
};

const PAGE_SIZE = 25;

function PortfolioDetail() {
  const t = useT();
  const { id } = Route.useParams();
  const { status: statusParam, client: clientParam } = Route.useSearch();
  const getFn = useServerFn(getPortfolio);
  const enrichFn = useServerFn(enrichPortfolioFromAttom);


  const qc = useQueryClient();

  const [segment, setSegment] = useState<Segment>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [contact, setContact] = useState<any | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["lender-portfolio", id],
    queryFn: () => getFn({ data: { id } }),
  });

  // Deep link: /lender/portfolio/$id?client=<clientId> opens that homeowner directly.
  const openedParam = useRef<string | null>(null);
  useEffect(() => {
    if (!clientParam || !data || openedParam.current === clientParam) return;
    const match = (data as any).clients?.find((c: any) => c.id === clientParam);
    if (match) {
      openedParam.current = clientParam;
      setContact(match);
    }
  }, [clientParam, data]);


  const enrich = useMutation({
    mutationFn: () => enrichFn({ data: { portfolioId: id } }),
    onMutate: () => {
      const toastId = toast.loading(t("biz.lpd.enrich_loading", { count: missingCount }));
      return { toastId };
    },
    onSuccess: (r: any, _v, ctx) => {
      toast.success(
        t("biz.lpd.enrich_success", { enriched: r.enriched, total: r.total }) +
          (r.skipped ? t("biz.lpd.enrich_skipped", { count: r.skipped }) : "") +
          (r.failed ? t("biz.lpd.enrich_failed", { count: r.failed }) : ""),
        { id: ctx?.toastId },
      );
      qc.invalidateQueries({ queryKey: ["lender-portfolio", id] });
    },
    onError: (e: any, _v, ctx) => toast.error(e.message, { id: ctx?.toastId }),
  });


  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const rows = data.clients.filter((c: any) => {
      if (statusParam === "activated" && c.consent_state === "cold-lead") return false;
      if (segment !== "all" && c.segment !== segment) return false;

      if (!q) return true;
      return (
        (c.full_name ?? "").toLowerCase().includes(q) ||
        (c.address ?? "").toLowerCase().includes(q) ||
        (c.city ?? "").toLowerCase().includes(q) ||
        (c.zip ?? "").toLowerCase().includes(q)
      );
    });

    // Rank enriched households first: most complete loan/equity picture on top,
    // then weighted by how actionable the numbers are.
    const rank = (c: any) => {
      let s = 0;
      if (c.equity_cents != null) s += 40;
      if (c.loan_balance_cents != null) s += 30;
      if (c.rate_at_close != null) s += 20;
      if (c.loan_at_close_cents != null) s += 10;
      if (c.missing_loan_data) s -= 25;
      return s;
    };

    return [...rows].sort((a: any, b: any) => {
      const d = rank(b) - rank(a);
      if (d !== 0) return d;
      const ea = a.equity_cents ?? -1;
      const eb = b.equity_cents ?? -1;
      if (eb !== ea) return eb - ea;
      return (a.full_name ?? "").localeCompare(b.full_name ?? "");
    });
  }, [data, segment, search, statusParam]);

  // Surface the single most actionable item at the top of the view.
  const priority = useMemo(() => {
    if (!data) return null;
    const topRefi = data.top_refi_opportunities?.[0];
    if (topRefi) {
      return {
        kind: "refi" as const,
        client: topRefi,
        title: t("biz.lpd.priority_save", {
          name: topRefi.full_name,
          amount: topRefi.savings_per_month_dollars.toLocaleString(),
        }),
        subtitle: t("biz.lpd.priority_sub", {
          rate: topRefi.rate_at_close ?? "—",
          balance: moneyCompact(topRefi.loan_balance_cents),
          refi: data.summary.benchmark_rate?.toFixed(2) ?? "—",
        }),
        next: data.top_refi_opportunities.slice(1, 4).map((c: any) => ({
          client: c,
          label: t("biz.lpd.priority_next", {
            name: c.full_name,
            amount: c.savings_per_month_dollars.toLocaleString(),
          }),
        })),
      };
    }
    const missing = data.clients?.filter((c: any) => c.missing_loan_data);
    if (missing?.length > 0) {
      return {
        kind: "enrich" as const,
        title: t(missing.length === 1 ? "biz.lpd.enrich_need_one" : "biz.lpd.enrich_need_many", {
          count: missing.length,
        }),
        subtitle: t("biz.lpd.enrich_need_sub"),
        next: [],
      };
    }
    return null;
  }, [data, t]);


  // A total that does not cover every client says how many it covers.
  const coverage = (known: number) =>
    data && known < data.summary.total
      ? t("biz.lpd.coverage", { known: known.toLocaleString(), total: data.summary.total.toLocaleString() })
      : undefined;

  const results = rosterResults(filtered.length, data?.contacts ?? [], search);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageRows = filtered.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const missingCount = data
    ? data.clients.filter((c: any) => c.missing_loan_data).length
    : 0;

  // Records are filled in continuously by the background engine — the queue
  // strip below shows live progress. Nothing is pulled on page load.





  return (
    <div className="space-y-6">
      {isLoading ? (
        <p className="text-sm text-muted-foreground">{t("biz.tasks.loading")}</p>
      ) : error ? (
        <p className="text-sm text-destructive">{(error as Error).message}</p>
      ) : data ? (
        <>





              {/* Record progress stays outside the search results */}
              <EnrichmentQueueStrip portfolioId={id} />

              {/* Client table with search + pagination */}

              <div className="rounded-3xl border border-border bg-card p-6 shadow-soft">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-semibold">
                    {t("biz.lpd.clients_count", { count: filtered.length.toLocaleString() })}
                  </h2>
                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <div className="relative w-full sm:w-auto">
                      <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                      <input
                        placeholder={t("biz.lpd.search_ph")}
                        value={search}
                        onChange={(e) => {
                          setSearch(e.target.value);
                          setPage(0);
                        }}
                        className="w-full rounded-full border border-border bg-background py-2 pl-9 pr-3 text-sm sm:w-64"
                      />
                    </div>
                    <Link
                      to="/lender/portfolio/$id/import"
                      params={{ id }}
                      className="inline-flex w-full items-center justify-center gap-1 rounded-full border border-border bg-background px-3 py-2.5 text-xs font-medium text-foreground hover:border-primary sm:w-auto sm:py-1.5"
                    >
                      <Upload className="h-3 w-3" /> {t("biz.lpd.add_clients")}
                    </Link>
                    <HomeownerAssignment portfolioId={id} orgId={data.portfolio.orgId} clients={data.clients} />

                    {missingCount > 0 && (
                      <button
                        onClick={() => enrich.mutate()}
                        disabled={enrich.isPending}
                        className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
                      >
                        {enrich.isPending ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Sparkles className="h-3 w-3" />
                        )}{" "}
                        {enrich.isPending
                          ? t("biz.lpd.enriching", { count: missingCount })
                          : t("biz.lpd.enrich_n", { count: missingCount })}
                      </button>
                    )}
                  </div>

                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <SegChip
                    label={t("biz.lpd.all_chip", { count: data.summary.total })}
                    active={segment === "all"}
                    tone="bg-foreground text-background border-foreground"
                    onClick={() => {
                      setSegment("all");
                      setPage(0);
                    }}
                  />
                  {(Object.keys(SEGMENT_TONE) as Array<keyof typeof SEGMENT_TONE>).map((s) => (
                    <SegChip
                      key={s}
                      label={`${t(`biz.lpd.seg.${s}` as TranslationKey)} ${data.segments[s] ?? 0}`}
                      active={segment === s}
                      tone={SEGMENT_TONE[s]}
                      onClick={() => {
                        setSegment(s);
                        setPage(0);
                      }}
                    />
                  ))}
                  <span className="flex w-full items-center gap-3 text-xs text-muted-foreground sm:ml-auto sm:w-auto">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3 text-growth" />
                      {t("biz.lpd.consented", { count: data.consent_counts.granted ?? 0 })}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Lock className="h-3 w-3" />
                      {t("biz.lpd.pending", { count: data.consent_counts.pending ?? 0 })}
                    </span>
                  </span>
                </div>

                {results.searching && (
                  <RosterResultCount homes={filtered.length} contacts={results.contactMatches.length}
                    homesLabel={{ en: ["client", "clients"], es: ["cliente", "clientes"] }} />
                )}
                {/* Matching contacts sit directly under search; homes follow. */}
                {results.contactsFirst && (
                  <ContactOnlyList portfolioId={id} contacts={data.contacts ?? []} query={search}
                    figures={[t("biz.lpd.th_balance"), t("biz.lpd.th_equity")]} ownerSearch={!!data.ownerSearchEnabled} first={true} />
                )}

                <div
                  className={`mt-4 space-y-3 md:hidden ${
                    enrich.isPending ? "pointer-events-none opacity-60" : ""
                  }`}
                >
                  {pageRows.length === 0 ? (
                    results.showNoMatch ? (
                      <p className="py-6 text-center text-sm text-muted-foreground">
                        {t("biz.lpd.no_match")}
                      </p>
                    ) : null
                  ) : (
                    pageRows.map((c: any) => (
                      <PersonCard
                        key={c.id}
                        name={c.full_name}
                        subtitle={[c.city, c.state].filter(Boolean).join(", ")}
                        pills={
                          <>
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                SEGMENT_TONE[c.segment as keyof typeof SEGMENT_TONE] ??
                                "bg-secondary text-muted-foreground border-border"
                              }`}
                            >
                              {t(`biz.lpd.seg.${c.segment}` as TranslationKey)}
                            </span>
                            <ConsentPill state={c.consent_state} />
                          </>
                        }
                        metrics={[
                          { label: t("biz.lpd.balance"), value: moneyCompact(c.loan_balance_cents) },
                          {
                            label: t("biz.lpd.rate_ltv"),
                            value: `${c.rate_at_close != null ? `${c.rate_at_close}%` : "—"} · ${c.ltv_pct != null ? `${c.ltv_pct}%` : "—"}`,
                          },
                        ]}
                        onAction={() => setContact(c)}
                      />
                    ))
                  )}
                </div>
                <div className={`mt-4 overflow-x-auto ${pageRows.length === 0 && !results.showNoMatch ? "hidden" : "hidden md:block"} ${enrich.isPending ? "pointer-events-none opacity-60" : ""}`}>
                  <table className="w-full min-w-[900px] text-left text-sm">
                    <thead className="sticky top-0 bg-card">
                      <tr className="border-b border-border text-xs uppercase text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">{t("biz.lpd.th_name")}</th>
                        <th className="py-2 pr-3 font-medium">{t("biz.lpd.th_location")}</th>
                        <th className="py-2 pr-3 font-medium">{t("biz.lpd.th_loan_close")}</th>
                        <th className="py-2 pr-3 font-medium">{t("biz.lpd.th_rate")}</th>
                        <th className="py-2 pr-3 font-medium">{t("biz.lpd.th_balance")}</th>
                        <th className="py-2 pr-3 font-medium">{t("biz.lpd.th_equity")}</th>
                        <th className="py-2 pr-3 font-medium">{t("biz.lpd.th_age")}</th>
                        <th className="py-2 pr-3 font-medium">{t("biz.lpd.th_segment")}</th>
                        <th className="py-2 pr-3 font-medium">{t("biz.lpd.th_consent")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((c: any, i: number) => (
                        <tr
                          key={c.id}
                          className={`border-b border-border/50 ${
                            i % 2 === 1 ? "bg-surface/40" : ""
                          }`}
                        >
                          <td className="py-2.5 pr-3">
                            <button
                              onClick={() => setContact(c)}
                              className="text-left font-medium text-primary hover:underline"
                            >
                              {c.full_name}
                            </button>
                          </td>
                          <td className="py-2.5 pr-3 text-muted-foreground">
                            {[c.city, c.state].filter(Boolean).join(", ")}
                          </td>
                          <td className="py-2.5 pr-3">{money(c.loan_at_close_cents)}</td>
                          <td className="py-2.5 pr-3">
                            {c.rate_at_close != null ? `${c.rate_at_close}%` : "—"}
                          </td>
                          <td className="py-2.5 pr-3">{moneyCompact(c.loan_balance_cents)}</td>
                          <td className="py-2.5 pr-3">{moneyCompact(c.equity_cents)}</td>
                          <td className="py-2.5 pr-3 text-muted-foreground">
                            {c.loan_age_years != null ? `${c.loan_age_years}y` : "—"}
                          </td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                SEGMENT_TONE[c.segment as keyof typeof SEGMENT_TONE] ??
                                "bg-secondary text-muted-foreground border-border"
                              }`}
                            >
                              {t(`biz.lpd.seg.${c.segment}` as TranslationKey)}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3">
                            <ConsentPill state={c.consent_state} />
                          </td>
                        </tr>
                      ))}
                      {pageRows.length === 0 && results.showNoMatch && (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-muted-foreground">
                            {t("biz.lpd.no_match")}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                {filtered.length > PAGE_SIZE && (
                  <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      {t("biz.lpd.showing", {
                        from: page * PAGE_SIZE + 1,
                        to: Math.min((page + 1) * PAGE_SIZE, filtered.length),
                        total: filtered.length,
                      })}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        disabled={page === 0}
                        onClick={() => setPage((p) => Math.max(0, p - 1))}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3 w-3" />
                      </button>
                      <span className="px-2">
                        {t("biz.lpd.page", { page: page + 1, pages: pageCount })}
                      </span>
                      <button
                        disabled={page >= pageCount - 1}
                        onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border disabled:opacity-40"
                      >
                        <ChevronRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Contacts kept without a property: outside segment filters and paging */}
                {!results.contactsFirst && (
                  <ContactOnlyList portfolioId={id} contacts={data.contacts ?? []} query={search}
                    figures={[t("biz.lpd.th_balance"), t("biz.lpd.th_equity")]} ownerSearch={!!data.ownerSearchEnabled} first={false} />
                )}
              </div>

              {/* Owners with several homes: a summary of the book, kept below the search results */}
              <OwnerGroups portfolioId={id} />

              {/* 1. What to do now */}
              {priority && (
                <PriorityCard
                  title={priority.title}
                  subtitle={priority.subtitle}
                  primaryAction={() => {
                    if (priority.kind === "refi" && priority.client) setContact(priority.client);
                    else if (priority.kind === "enrich") enrich.mutate();
                  }}
                  primaryActionLabel={
                    priority.kind === "refi" ? t("biz.at.view_homeowner") : t("biz.lpd.enrich_records")
                  }
                  tone={priority.kind === "refi" ? "opportunity" : "attention"}
                  secondaryActions={priority.next?.map((n: any) => ({
                    label: n.label,
                    onClick: () => setContact(n.client),
                  }))}
                />
              )}

              {/* 2. Opportunities */}
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <TrendingDown className="h-4 w-4 text-primary" />
                  <h2 className="text-base font-semibold">
                    {t("biz.lpd.refi_title", { rate: data.summary.benchmark_rate?.toFixed(2) ?? "—" })}
                  </h2>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("biz.lpd.refi_hint")}
                </p>
                <div className="space-y-3 md:hidden">
                  {data.top_refi_opportunities.length === 0 ? (
                      <p className="py-4 text-center text-sm text-muted-foreground">
                      {t("biz.lpd.no_savings")}
                    </p>
                  ) : (
                    data.top_refi_opportunities.map((c: any) => (
                      <OpportunityCard
                        key={c.id}
                        pill={<StatusPill tone="attention">{t("biz.lpd.high_opportunity")}</StatusPill>}
                        name={c.full_name}
                        subtitle={[c.city, c.state].filter(Boolean).join(", ")}
                        heroLabel={t("biz.lpd.est_savings")}
                        heroValue={`$${c.savings_per_month_dollars.toLocaleString()}`}
                        metrics={[
                          { label: t("biz.lpd.balance"), value: moneyCompact(c.loan_balance_cents) },
                          { label: t("biz.lpd.rate_ltv"), value: `${c.rate_at_close != null ? `${c.rate_at_close}%` : "—"} · ${c.ltv_pct != null ? `${c.ltv_pct}%` : "—"}` },
                        ]}
                        onAction={() => setContact(c)}
                      />
                    ))
                  )}
                </div>
                <div className="hidden overflow-x-auto md:block">
                  <div className="rounded-3xl border border-border bg-card p-4 shadow-soft">
                    <table className="w-full min-w-[640px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-border text-xs uppercase text-muted-foreground">
                          <th className="py-2 pr-3 font-medium">{t("biz.lpd.th_client")}</th>
                          <th className="py-2 pr-3 font-medium">{t("biz.lpd.th_rate")}</th>
                          <th className="py-2 pr-3 font-medium">{t("biz.lpd.th_balance")}</th>
                          <th className="py-2 pr-3 font-medium">{t("biz.lpd.th_ltv")}</th>
                          <th className="py-2 pr-3 font-medium">{t("biz.lpd.est_savings")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.top_refi_opportunities.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-muted-foreground">
                              {t("biz.lpd.no_savings")}
                            </td>
                          </tr>
                        ) : (
                          data.top_refi_opportunities.map((c: any) => (
                            <tr key={c.id} className="border-b border-border/60">
                              <td className="py-2.5 pr-3">
                                <button
                                  onClick={() => setContact(c)}
                                  className="text-left font-medium text-primary hover:underline"
                                >
                                  {c.full_name}
                                </button>
                                <div className="text-xs text-muted-foreground">
                                  {[c.city, c.state].filter(Boolean).join(", ")}
                                </div>
                              </td>
                              <td className="py-2.5 pr-3">
                                {c.rate_at_close != null ? `${c.rate_at_close}%` : "—"}
                              </td>
                              <td className="py-2.5 pr-3">{moneyCompact(c.loan_balance_cents)}</td>
                              <td className="py-2.5 pr-3">
                                {c.ltv_pct != null ? `${c.ltv_pct}%` : "—"}
                              </td>
                              <td className="py-2.5 pr-3 font-semibold text-growth">
                                ${c.savings_per_month_dollars.toLocaleString()}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              <CopilotSearch
                portfolioId={id}
                detailPath={(r) => ({
                  to: "/lender/portfolio/$id",
                  params: { id: r.portfolio_id },
                  search: { client: r.id },
                })}
              />

              {/* 3. Book header: rate, summary, filters */}

              <section className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <h2 className="text-base font-semibold">{t("biz.lpd.your_book")}</h2>
                  <ComparisonRate orgId={data.portfolio.orgId} summary={data.summary} />
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <SummaryTile label={t("biz.lpd.st_clients")} value={data.summary.total.toLocaleString()} />
                  <SummaryTile
                    label={t("biz.lpd.st_originated")}
                    value={moneyCompact(data.summary.total_loan_cents)}
                    note={coverage(data.summary.loan_known)}
                  />
                  <SummaryTile
                    label={t("biz.lpd.st_est_balance")}
                    value={moneyCompact(data.summary.total_balance_cents)}
                    note={coverage(data.summary.balance_known)}
                  />
                  <SummaryTile
                    label={t("biz.lb.est_equity")}
                    value={moneyCompact(data.summary.total_equity_cents)}
                    note={coverage(data.summary.equity_known)}
                  />
                  <SummaryTile
                    label={t("biz.lpd.st_avg_rate")}
                    value={data.summary.avg_rate != null ? `${data.summary.avg_rate.toFixed(2)}%` : "—"}
                    note={coverage(data.summary.rate_known)}
                  />
                </div>

              </section>
        </>
      ) : null}
      <LenderBriefDialog
        clientId={contact?.id ?? null}
        name={contact?.full_name ?? null}
        subtitle={
          contact
            ? [contact.address, contact.city, contact.state].filter(Boolean).join(", ") || undefined
            : undefined
        }
        email={contact?.email ?? null}
        phone={contact?.phone ?? null}
        onClose={() => setContact(null)}
      />
    </div>

  );
}


function SummaryTile({ label, value, note }: { label: string; value: string; note?: string | undefined }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tracking-tight">{value}</p>
      {note && <p className="mt-0.5 text-[11px] text-muted-foreground">{note}</p>}
    </div>
  );
}

function SegChip({
  label,
  active,
  tone,
  onClick,
}: {
  label: string;
  active: boolean;
  tone: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
        active ? tone : "border-border bg-background text-muted-foreground hover:border-foreground/30"
      }`}
    >
      {label}
    </button>
  );
}

function ConsentPill({ state }: { state: string }) {
  const t = useT();
  if (state === "granted")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-growth/15 px-2 py-0.5 text-[10px] font-medium text-growth">
        <CheckCircle2 className="h-3 w-3" /> {t("biz.lpd.consent_granted")}
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
      <Lock className="h-3 w-3" />{" "}
      {state === "cold-lead" ? t("biz.lpd.consent_cold") : t("biz.lpd.consent_pending")}
    </span>
  );
}
