import { useEffect, useRef, useState } from "react";
import { ChevronRight, Sparkles } from "lucide-react";
import heroPhoto from "@/assets/home-hero-photo.jpg.asset.json";
import { ProgressRing, RingNumber } from "@/components/progress-ring";
import { useLanguage } from "@/lib/i18n";

/**
 * Fictional sample home for marketing pages. The figures agree with each other:
 * value − property debt = equity, and the equity ring is equity ÷ value.
 */
const SAMPLE = { value: 482_000, debt: 296_000, score: 86, maintenance: 80, systems: 75, documents: 60 };
const EQUITY = SAMPLE.value - SAMPLE.debt;
const EQUITY_PCT = Math.round((EQUITY / SAMPLE.value) * 100);

/**
 * The homeowner Home screen as shown on public pages: same order, colours and
 * ring component as the real dashboard, with fixed fictional figures. It reads
 * no account, makes no request and links nowhere.
 */
export function HomeownerDashboardPreview({ className = "", eager = false }: { className?: string; eager?: boolean }) {
  const { t, language } = useLanguage();
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const money = (n: number) =>
    new Intl.NumberFormat(language === "es" ? "es-US" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
  const count = (value: number, suffix = "") =>
    seen ? <RingNumber value={value} suffix={suffix} /> : <span className="opacity-0">{value}{suffix}</span>;
  const share = (pct: number) => (seen ? pct / 100 : null);
  const rings = [
    { label: t("dash.health.ring.equity"), pct: EQUITY_PCT, tone: "text-ring-equity" },
    { label: t("dash.health.ring.maintenance"), pct: SAMPLE.maintenance, tone: "text-ring-maintenance" },
    { label: t("dash.health.ring.systems"), pct: SAMPLE.systems, tone: "text-ring-systems" },
    { label: t("dash.health.ring.documents"), pct: SAMPLE.documents, tone: "text-ring-documents" },
  ];
  const label = `text-[9px] font-bold uppercase leading-tight tracking-wide text-muted-foreground ${language === "es" ? "flex min-h-[2lh] items-end" : "truncate"}`;

  return (
    <figure
      ref={ref}
      aria-label={t("pub.home.preview.alt")}
      data-testid="dashboard-preview"
      className={`mx-auto w-full max-w-[340px] overflow-hidden rounded-[2rem] border border-border bg-card text-left shadow-elevated ${className}`}
    >
      <div className="relative h-40 overflow-hidden">
        <img src={heroPhoto.url} alt={t("pub.home.demo_photo_alt")} width={1920} height={1200} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} className="absolute inset-0 h-full w-full object-cover" />
        <div className="home-photo-vignette absolute inset-0" aria-hidden />
        <span className="absolute right-3 top-3 block rounded-full bg-card p-1 shadow-elevated">
          <ProgressRing value={share(SAMPLE.score)} stroke={8} className="w-[72px] text-ring-score">
            <span className="text-center leading-none">
              <span className="block text-[22px] font-bold tabular-nums text-fin-value" data-testid="preview-score">{count(SAMPLE.score)}</span>
              <span className="mx-auto mt-0.5 block max-w-[46px] text-balance text-[8px] font-semibold leading-[1.1] text-muted-foreground" data-testid="score-badge-caption">{t("dash.score.label")}</span>
            </span>
          </ProgressRing>
        </span>
        <p className="absolute inset-x-0 bottom-0 truncate p-3 text-base font-semibold text-primary-foreground">{t("pub.home.demo.address")}</p>
      </div>

      <div className="space-y-3 p-3">
        <div className="flex h-11 items-center gap-1.5 rounded-full border-2 border-ai-bar-accent bg-ai-bar-surface px-3">
          <Sparkles className="h-4 w-4 shrink-0 stroke-[2.25] text-ai-bar-accent" aria-hidden />
          <span className="shrink-0 text-xs font-bold text-sucasa-navy">SuCasa AI</span>
          <span className="h-4 w-px shrink-0 bg-border" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">{t("dash.ask.placeholder")}</span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
        </div>

        <div className="grid grid-cols-2 divide-x divide-fin-card-border rounded-2xl border border-fin-card-border bg-card">
          <div className="min-w-0 px-3 py-2.5">
            <p className={label}>{t("dash.money.value")}</p>
            <p className="mt-0.5 truncate text-xl font-bold tabular-nums text-fin-value" data-testid="preview-value">{money(SAMPLE.value)}</p>
          </div>
          <div className="min-w-0 px-3 py-2.5">
            <p className={label}>{t("dash.money.equity")}</p>
            <p className="mt-0.5 truncate text-xl font-bold tabular-nums text-fin-equity" data-testid="preview-equity">{money(EQUITY)}</p>
            <p className="truncate text-[10px] text-muted-foreground">{t("dash.money.equity_pct", { pct: EQUITY_PCT })}</p>
          </div>
        </div>

        <div>
          <p className="px-1 text-sm font-bold text-sucasa-navy">{t("dash.health.title")}</p>
          <div className="mt-1.5 grid grid-cols-4 gap-2">
            {rings.map((ring, index) => (
              <div key={ring.label} className="flex min-w-0 flex-col items-center gap-1" data-testid="preview-ring">
                <ProgressRing value={share(ring.pct)} delay={index * 120} className={`w-full max-w-16 ${ring.tone}`}>
                  <span className="text-sm font-bold tabular-nums text-sucasa-navy">{count(ring.pct, "%")}</span>
                </ProgressRing>
                <span className="text-center text-[9px] font-semibold leading-tight text-sucasa-navy">{ring.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-sucasa-navy p-3 text-primary-foreground">
          <p className="text-[9px] font-bold uppercase tracking-wide text-sucasa-orange">{t("dash.next.label")}</p>
          <p className="mt-1 text-sm font-semibold leading-snug">{t("pub.home.demo.care_value")}</p>
          <p className="mt-0.5 text-[11px] leading-snug text-primary-foreground/75">{t("pub.home.preview.next_body")}</p>
          <span className="mt-2.5 block rounded-full bg-sucasa-orange px-3 py-2 text-center text-xs font-semibold text-sucasa-orange-foreground">{t("pub.home.preview.next_cta")}</span>
        </div>
      </div>
      <figcaption className="border-t border-border px-3 py-2 text-center text-[10px] text-muted-foreground">{t("pub.home.preview.sample")}</figcaption>
    </figure>
  );
}
