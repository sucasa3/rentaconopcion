import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, Mail } from "lucide-react";
import heroAsset from "@/assets/offer-family-door.jpg.asset.json";
import agentAsset from "@/assets/offer-agent-partners.jpg.asset.json";
import teamAsset from "@/assets/offer-team-setup.jpg.asset.json";
import phoneAsset from "@/assets/offer-home-profile-phone.png.asset.json";
import logoAsset from "@/assets/sucasa-logo.png.asset.json";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n";
import { OFFER_CONTACT_LINE, christmasOfferEnded, offerDeadlineLine, offerContent, offerMailto, type OfferAudience, type RichText } from "@/lib/christmas-offer-content";

const WRAP = "mx-auto w-full max-w-6xl px-5 sm:px-8";
const H2 = "font-offer-serif text-[2rem] font-semibold leading-[1.1] text-offer-ink sm:text-[2.75rem]";
const PRIMARY = "h-auto min-h-12 w-full py-3 whitespace-normal bg-sucasa-navy px-6 text-base text-primary-foreground hover:bg-sucasa-navy/90 sm:w-auto";
const SECONDARY = "h-auto min-h-12 w-full py-3 whitespace-normal border-offer-ink/25 bg-transparent px-6 text-base text-offer-ink hover:bg-offer-ink/5 hover:text-offer-ink sm:w-auto";

function Rich({ parts }: { parts: RichText }) {
  return <>{parts.map(([text, accent], i) => accent ? <span key={i} className="text-offer-red">{text}</span> : <span key={i}>{text}</span>)}</>;
}

function Points({ points }: { points: { title: string; body: string }[] }) {
  return (
    <ul className="mt-7 space-y-5">
      {points.map((p) => (
        <li key={p.title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 text-base leading-relaxed text-offer-body sm:text-lg">
          <span aria-hidden className="mt-[0.7em] h-1.5 w-1.5 rounded-full bg-sucasa-orange" />
          <span><strong className="font-semibold text-offer-ink">{p.title}</strong>{p.body ? <> — {p.body}</> : null}</span>
        </li>
      ))}
    </ul>
  );
}

function Ctas({ audience }: { audience: OfferAudience }) {
  const { language } = useLanguage();
  const c = offerContent(audience, language);
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
      <Button asChild size="lg" className={PRIMARY}>
        <a href={offerMailto(audience)}><Mail aria-hidden /> {c.primaryCta}</a>
      </Button>
      <Button asChild size="lg" variant="outline" className={SECONDARY}>
        <Link to="/report">{c.sampleCta} <ArrowRight aria-hidden /></Link>
      </Button>
    </div>
  );
}

/** Shared layout for /lenders/offer and /christmas-gift. */
export function ChristmasOfferPage({ audience }: { audience: OfferAudience }) {
  const { language } = useLanguage();
  const c = offerContent(audience, language);
  const [ended, setEnded] = useState<boolean | null>(null);
  useEffect(() => {
    const update = () => setEnded(christmasOfferEnded(new Date()));
    update();
    const timer = window.setInterval(update, 1000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  const office = c.office ? (
    <section className="border-b border-offer-line bg-offer-ivory">
      <div className={`${WRAP} py-14 md:py-20`}>
        <h2 className={H2}>{c.office.title}</h2>
        <Points points={c.office.points} />
      </div>
    </section>
  ) : null;
  return (
    <div className="min-h-screen bg-offer-ivory text-offer-ink">
      <header className="border-b border-offer-line bg-offer-ivory">
        <div className={`${WRAP} flex h-16 items-center justify-between gap-3`}>
          <Link to="/" aria-label="SuCasa" className="shrink-0"><img src={logoAsset.url} alt="SuCasa" className="h-8 w-auto" /></Link>
          <LanguageSwitcher compact showIcon={false} />
        </div>
      </header>

      <main>
        <section className="bg-offer-ivory">
          <div className={`${WRAP} grid gap-8 py-10 md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] md:items-center md:gap-12 md:py-16`}>
            <div className="min-w-0">
              <p className="text-sm font-semibold uppercase tracking-[0.14em] text-sucasa-orange">{c.eyebrow}</p>
              <h1 className="mt-4 font-offer-serif text-[2.6rem] font-semibold leading-[1.04] text-offer-ink sm:text-6xl lg:text-[4.25rem]"><Rich parts={c.headline} /></h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-offer-body">{c.intro}</p>
            </div>
            <img src={heroAsset.url} alt={c.heroAlt} width={1410} height={935} fetchPriority="high" className="aspect-[4/3] w-full rounded-3xl object-cover object-[35%_center] md:aspect-[5/6] lg:aspect-[4/3]" />
          </div>
        </section>

        {audience === "lender" && office ? <div className="border-t border-offer-line">{office}</div> : null}

        <section className={`${audience === "lender" ? "border-b" : "border-y"} border-offer-line bg-background`}>
          <div className={`${WRAP} grid gap-10 py-14 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] md:items-center md:py-20`}>
            <div className="min-w-0"><h2 className={H2}>{c.receive.title}</h2><Points points={c.receive.points} /></div>
            <figure className="rounded-3xl bg-offer-blush px-6 py-8">
              <img src={phoneAsset.url} alt={c.receive.phoneAlt} width={490} height={980} loading="lazy" className="mx-auto h-auto w-full max-w-[240px]" />
              <figcaption className="mt-4 text-center text-xs uppercase tracking-[0.14em] text-offer-body">{c.receive.demoNote}</figcaption>
            </figure>
          </div>
        </section>

        <section className="bg-offer-ivory">
          <div className={`${WRAP} grid gap-10 py-14 md:grid-cols-2 md:items-center md:py-20`}>
            <img src={agentAsset.url} alt={c.agents.imageAlt} width={977} height={930} loading="lazy" className="order-last aspect-[4/3] w-full rounded-3xl object-cover md:order-first md:aspect-square" />
            <div className="min-w-0"><h2 className={H2}><Rich parts={c.agents.title} /></h2><Points points={c.agents.points} /></div>
          </div>
        </section>

        <section className="border-y border-offer-line bg-background">
          <div className={`${WRAP} py-14 md:py-20`}>
            <h2 className={H2}>{c.setup.title}</h2>
            <div className="mt-8 grid gap-8 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] md:items-stretch">
              <ol className="space-y-4">
                {c.setup.steps.map((s, i) => (
                  <li key={s.title} className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-3 rounded-2xl border border-offer-line bg-offer-ivory p-5 sm:grid-cols-[3.5rem_minmax(0,1fr)] sm:p-6">
                    <span aria-hidden className="font-offer-serif text-4xl font-semibold leading-none text-offer-red">{i + 1}</span>
                    <div className="min-w-0"><h3 className="text-lg font-semibold text-offer-ink">{s.title}</h3><p className="mt-1 text-base leading-relaxed text-offer-body">{s.body}</p></div>
                  </li>
                ))}
              </ol>
              <img src={teamAsset.url} alt={c.setup.imageAlt} width={977} height={825} loading="lazy" className="aspect-[4/3] h-full w-full rounded-3xl object-cover md:aspect-auto" />
            </div>
          </div>
        </section>

        {audience === "closing" ? office : null}

        {c.included ? (
          <section className="bg-offer-ivory">
            <div className={`${WRAP} py-14 md:py-20`}>
              <h2 className={H2}>{c.included.title}</h2>
              <ul className="mt-8 grid gap-4 sm:grid-cols-3">
                {c.included.items.map((it) => (
                  <li key={it.body} className="rounded-2xl border border-offer-line bg-background p-6">
                    <p className="font-offer-serif text-4xl font-semibold leading-none text-offer-ink">{it.title}</p>
                    <p className="mt-3 border-t-2 border-sucasa-orange pt-3 text-base leading-relaxed text-offer-body">{it.body}</p>
                  </li>
                ))}
              </ul>
              {c.included.details ? (
                <div className="mt-6 space-y-3 text-base leading-relaxed text-offer-body">
                  {c.included.details.map((detail) => <p key={detail}>{detail}</p>)}
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        <section className={c.included ? "border-t border-offer-line bg-background" : "bg-offer-ivory"}>
          <div className={`${WRAP} flex flex-col items-center py-16 text-center md:py-24`}>
            <h2 className="max-w-3xl font-offer-serif text-[2.1rem] font-semibold leading-[1.1] text-offer-red sm:text-5xl">{c.closing.title}</h2>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-offer-body">{c.closing.body}</p>
            <p className="mt-8 min-h-6 text-sm leading-relaxed text-offer-body" aria-live="polite">{ended === null ? null : offerDeadlineLine(language, ended)}</p>
            <div className="mt-3 w-full sm:w-auto"><Ctas audience={audience} /></div>
            <p className="mt-6 text-sm text-offer-body">{OFFER_CONTACT_LINE}</p>
            <img src={logoAsset.url} alt="SuCasa" loading="lazy" className="mt-10 h-9 w-auto" />
          </div>
        </section>
      </main>
    </div>
  );
}
