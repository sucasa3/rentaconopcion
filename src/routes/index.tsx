import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, ChartNoAxesCombined, Sparkles, Wrench } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { HomeownerDashboardPreview } from "@/components/homeowner-dashboard-preview";
import { ProviderHelpVisual } from "@/components/homepage-product";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n";
import { AddressAutocomplete, type AddressValue } from "@/components/address-autocomplete";
import { EMPTY_ADDRESS, parseAddressLine, readPendingHome, writePendingHome } from "@/lib/pending-home";

const ADDRESS_INPUT_ID = "home-address";

/** Brings the visitor to the hero address field, keeping whatever they already typed. */
function focusAddressField(event: { preventDefault: () => void }) {
  const input = document.getElementById(ADDRESS_INPUT_ID);
  if (!input) return;
  event.preventDefault();
  input.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  input.focus({ preventScroll: true });
}

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SuCasa — Know Your Home, and What to Do Next." },
      {
        name: "description",
        content: "See what your home may be worth, what it needs, and how to take care of it, before small problems become expensive ones.",
      },
      { property: "og:title", content: "SuCasa — Know Your Home, and What to Do Next." },
      {
        property: "og:description",
        content: "See what your home may be worth, what it needs, and how to take care of it.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Home,
});

function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="flex-1 overflow-hidden">
        <Hero />
        <HomeownerProduct />
        <ProviderHelp />
        <FinalAction />
      </main>
      <SiteFooter />
    </div>
  );
}

function Hero() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [address, setAddress] = useState<AddressValue>(EMPTY_ADDRESS);
  const [missing, setMissing] = useState(false);

  // An address entered earlier in this browser is kept, never asked for again.
  useEffect(() => {
    const pending = readPendingHome();
    if (pending) setAddress(pending);
  }, []);

  function findMyHome(event: React.FormEvent) {
    event.preventDefault();
    if (!address.street.trim()) {
      setMissing(true);
      document.getElementById(ADDRESS_INPUT_ID)?.focus();
      return;
    }
    // A suggestion fills city, state and ZIP; a typed full line is split the same way.
    writePendingHome(address.city || address.zip ? address : parseAddressLine(address.street));
    void navigate({ to: "/onboarding" });
  }

  return (
    <section className="gradient-hero relative">
      <div className="mx-auto max-w-7xl px-5 pb-8 pt-12 sm:pb-14 sm:pt-20">
        <div className="mx-auto max-w-4xl text-center">
          <h1 className="text-balance text-[2.5rem] font-semibold leading-[1.05] text-sucasa-navy sm:text-7xl">
            <span className="block">{t("pub.home.v2.h1_a")}</span>
            <span className="block text-sucasa-orange">{t("pub.home.v2.h1_b")}</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-foreground sm:text-xl">{t("pub.home.v2.sub")}</p>
          <form onSubmit={findMyHome} noValidate className="mx-auto mt-7 grid max-w-2xl gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
            <AddressAutocomplete
              compact
              inputId={ADDRESS_INPUT_ID}
              placeholder={t("pub.home.v2.address_ph")}
              value={address}
              onChange={(next) => {
                setMissing(false);
                setAddress(next);
              }}
            />
            <Button type="submit" size="lg" className="h-12 w-full rounded-full px-7 shadow-elevated sm:w-auto">
              {t("pub.home.v2.cta_primary")} <ArrowRight />
            </Button>
            {missing ? <p role="alert" className="px-4 text-left text-sm text-destructive sm:col-span-2">{t("pub.home.v2.address_required")}</p> : null}
          </form>
          <a href="#my-home-showcase" className="mt-4 inline-block text-sm font-medium text-sucasa-navy underline-offset-4 hover:underline">
            {t("pub.home.v2.cta_secondary")}
          </a>
        </div>
      </div>
    </section>
  );
}

function HomeownerProduct() {
  const { t } = useLanguage();
  const benefits = [
    { icon: <ChartNoAxesCombined />, title: t("pub.home.v2.b1_title"), body: t("pub.home.v2.b1_body") },
    { icon: <Wrench />, title: t("pub.home.v2.b2_title"), body: t("pub.home.v2.b2_body") },
    { icon: <Sparkles />, title: t("pub.home.v2.b3_title"), body: t("pub.home.v2.b3_body") },
  ];
  return (
    <section id="my-home-showcase" className="gradient-hero scroll-mt-20 border-b border-border px-5 pb-14 pt-2 sm:pb-20">
      <div className="mx-auto grid max-w-5xl gap-8 md:grid-cols-[340px_minmax(0,1fr)] md:items-center md:gap-14">
        <HomeownerDashboardPreview />
        <div className="min-w-0">
          <h2 className="mb-6 text-2xl font-semibold leading-tight text-sucasa-navy sm:mb-8 sm:text-3xl">{t("pub.home.v2.benefits_title")}</h2>
          <ul className="space-y-5 sm:space-y-7">
            {benefits.map((benefit) => (
              <li key={benefit.title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-surface-warm text-sucasa-orange [&_svg]:h-5 [&_svg]:w-5">{benefit.icon}</span>
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold leading-snug text-sucasa-navy sm:text-2xl">{benefit.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground sm:text-base">{benefit.body}</p>
                </div>
              </li>
            ))}
          </ul>
          <Button asChild size="lg" className="mt-7 h-12 w-full rounded-full px-7 shadow-elevated sm:w-auto">
            <a href={`#${ADDRESS_INPUT_ID}`} onClick={focusAddressField}>{t("pub.home.v2.cta_primary")} <ArrowRight /></a>
          </Button>
        </div>
      </div>
    </section>
  );
}

function ProviderHelp() {
  return (
    <section className="border-b border-border bg-background px-5 py-10 sm:py-14">
      <div className="mx-auto max-w-4xl">
        <ProviderHelpVisual />
      </div>
    </section>
  );
}

function FinalAction() {
  const { t } = useLanguage();
  return (
    <section className="bg-surface-warm px-5 pb-16 sm:pb-20">
      <div className="mx-auto max-w-6xl rounded-2xl bg-sucasa-navy px-6 py-9 text-center text-primary-foreground shadow-elevated sm:px-12 sm:py-12">
        <ChartNoAxesCombined className="mx-auto h-7 w-7 text-sucasa-orange" />
        <h2 className="mx-auto mt-4 max-w-3xl text-balance text-3xl font-semibold leading-tight sm:text-5xl">{t("pub.home.final.title")}</h2>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-primary-foreground/75 sm:text-base">{t("pub.home.final.sub")}</p>
        <Button asChild size="lg" className="mt-6 h-12 rounded-full bg-sucasa-orange px-7 text-sucasa-orange-foreground hover:bg-sucasa-orange/90">
          <a href={`#${ADDRESS_INPUT_ID}`} onClick={focusAddressField} data-testid="final-find-home">{t("pub.home.v2.cta_primary")}<ArrowRight /></a>
        </Button>
      </div>
    </section>
  );
}