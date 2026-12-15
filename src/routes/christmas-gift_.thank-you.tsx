import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Mail } from "lucide-react";
import logoAsset from "@/assets/sucasa-logo.png.asset.json";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n";
import { getPackageOrderConfirmation } from "@/lib/christmas-package.functions";
import { PACKAGE_CONTACT_EMAIL, activationLine, formatDay, formatMoney, packageCopy, waveCount } from "@/lib/christmas-package";

const SLOW_AFTER_MS = 45_000;

export const Route = createFileRoute("/christmas-gift_/thank-you")({
  validateSearch: (search: Record<string, unknown>): { session_id?: string } => {
    const id = search["session_id"];
    return typeof id === "string" && /^cs_[A-Za-z0-9_]{10,200}$/.test(id) ? { session_id: id } : {};
  },
  head: () => ({
    meta: [
      { title: "Thank you — SuCasa 2027 homeowner-planning package" },
      { name: "description", content: "Your SuCasa 2027 homeowner-planning package purchase and next steps." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Thank you — SuCasa 2027 homeowner-planning package" },
      { property: "og:description", content: "Your SuCasa 2027 homeowner-planning package purchase and next steps." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" as const },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&display=swap" },
    ],
  }),
  component: ThankYouPage,
});

function ThankYouPage() {
  const { session_id: sessionId } = Route.useSearch();
  const { language } = useLanguage();
  const t = packageCopy(language).thanks;
  const read = useServerFn(getPackageOrderConfirmation);
  // The purchase is shown only once the payment webhook has recorded it; until then this page waits and asks again.
  const { data, isError } = useQuery({
    queryKey: ["package-confirmation", sessionId],
    queryFn: () => read({ data: { sessionId: sessionId ?? "" } }),
    enabled: Boolean(sessionId),
    refetchInterval: (q) => (q.state.data?.status === "pending" || q.state.data === undefined ? 3000 : false),
    retry: 2,
  });
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const neil = (
    <a href={`mailto:${PACKAGE_CONTACT_EMAIL}`} className="inline-flex items-center gap-1.5 font-semibold text-offer-ink underline underline-offset-4">
      <Mail aria-hidden className="h-4 w-4" /> {PACKAGE_CONTACT_EMAIL}
    </a>
  );
  const status = !sessionId || isError ? "not_found" : (data?.status ?? "pending");
  const h1 = "font-offer-serif text-[2.4rem] font-semibold leading-[1.06] text-offer-ink sm:text-6xl";

  return (
    <div className="min-h-screen bg-offer-ivory text-offer-ink">
      <header className="border-b border-offer-line">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between gap-3 px-5 sm:px-8">
          <Link to="/" aria-label="SuCasa" className="shrink-0"><img src={logoAsset.url} alt="SuCasa" className="h-8 w-auto" /></Link>
          <LanguageSwitcher compact showIcon={false} />
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8 md:py-20">
        {status === "pending" ? (
          <div role="status" aria-live="polite">
            <Loader2 aria-hidden className="h-8 w-8 animate-spin text-sucasa-orange" />
            <h1 className={`mt-6 ${h1}`}>{t.processingTitle}</h1>
            <p className="mt-5 text-lg leading-relaxed text-offer-body">{t.processingBody}</p>
            {slow ? <p className="mt-5 text-base leading-relaxed text-offer-body">{t.slow} {neil}</p> : null}
          </div>
        ) : null}

        {status === "not_found" ? (
          <div>
            <h1 className={h1}>{t.notFoundTitle}</h1>
            <p className="mt-5 text-lg leading-relaxed text-offer-body">{t.notFoundBody}</p>
            <p className="mt-5">{neil}</p>
          </div>
        ) : null}

        {data && (data.status === "failed" || data.status === "expired") ? (
          <div>
            <h1 className={h1}>{t.failedTitle}</h1>
            <p className="mt-5 text-lg leading-relaxed text-offer-body">{data.status === "expired" ? t.expiredBody : t.failedBody}</p>
            <Button asChild size="lg" className="mt-8 h-auto min-h-12 w-full whitespace-normal bg-sucasa-navy px-6 py-3 text-base text-primary-foreground hover:bg-sucasa-navy/90 sm:w-auto">
              <Link to={data.backTo} hash="packages">{t.retry}</Link>
            </Button>
          </div>
        ) : null}

        {data?.status === "paid" ? (
          <div>
            <h1 className={h1}>{t.title}</h1>
            {data.test ? <p className="mt-4 inline-block rounded-full bg-sucasa-orange/15 px-3 py-1 text-sm font-medium text-offer-ink">{t.testNote}</p> : null}

            <section aria-labelledby="purchase" className="mt-8 rounded-3xl border border-offer-line bg-background p-6 sm:p-8">
              <h2 id="purchase" className="text-sm font-semibold uppercase tracking-[0.14em] text-sucasa-orange">{t.summary}</h2>
              <dl className="mt-4 divide-y divide-offer-line text-base">
                {([
                  [t.labels.office, data.officeName],
                  [t.labels.pkg, data.packageName],
                  [t.labels.paid, formatMoney(data.amountPaidCents)],
                  [t.labels.activations, activationLine(data.activations, language)],
                  [t.labels.waves, waveCount(data.waves, language)],
                  [t.labels.dates, t.through(formatDay(data.startsOn, language), formatDay(data.serviceThrough, language))],
                ] as const).map(([label, value]) => (
                  <div key={label} className="grid gap-1 py-3 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
                    <dt className="text-offer-body">{label}</dt>
                    <dd className="min-w-0 break-words font-semibold text-offer-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <h2 className="mt-12 font-offer-serif text-[2rem] font-semibold leading-[1.1] text-offer-ink sm:text-[2.5rem]">{t.nextTitle}</h2>
            <ol className="mt-6 space-y-4">
              {t.steps.map((s, i) => (
                <li key={s.title} className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-3 rounded-2xl border border-offer-line bg-background p-5 sm:grid-cols-[3.5rem_minmax(0,1fr)] sm:p-6">
                  <span aria-hidden className="font-offer-serif text-4xl font-semibold leading-none text-offer-accent">{i + 1}</span>
                  <div className="min-w-0"><h3 className="text-lg font-semibold text-offer-ink">{s.title}</h3><p className="mt-1 text-base leading-relaxed text-offer-body">{s.body}</p></div>
                </li>
              ))}
            </ol>
            <div className="mt-8 rounded-2xl bg-offer-blush p-5 text-base leading-relaxed text-offer-ink sm:p-6">
              <p className="font-semibold">{t.secure}</p>
              <p className="mt-2 text-offer-body">{t.upload}</p>
              <p className="mt-3">{neil}</p>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
