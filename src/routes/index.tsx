import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ChartNoAxesCombined, Sparkles, Wrench } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { HomeownerDashboardPreview } from "@/components/homeowner-dashboard-preview";
import { ProviderHelpVisual } from "@/components/homepage-product";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SuCasa — Find Your Home. Discover What’s Next." },
      {
        name: "description",
        content: "Get a personalized dashboard for the home you own, with estimated value, equity, maintenance priorities and an AI guide to help you plan ahead.",
      },
      { property: "og:title", content: "SuCasa — Find Your Home. Discover What’s Next." },
      {
        property: "og:description",
        content: "A personalized dashboard for the home you own: estimated value, equity, maintenance priorities and an AI guide.",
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
  return (
    <section className="gradient-hero relative">
      <div className="mx-auto max-w-7xl px-5 pb-8 pt-12 sm:pb-14 sm:pt-20">
        <div className="mx-auto max-w-4xl text-center">
          <h1 className="text-[2.5rem] font-semibold leading-[1.05] text-sucasa-navy sm:text-7xl">
            {t("pub.home.v2.h1_a")} <span className="text-sucasa-orange">{t("pub.home.v2.h1_b")}</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-foreground sm:text-xl">{t("pub.home.v2.sub")}</p>
          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild size="lg" className="h-12 w-full rounded-full px-7 shadow-elevated sm:w-auto">
              <Link to="/onboarding">{t("pub.home.v2.cta_primary")} <ArrowRight /></Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 w-full rounded-full px-7 sm:w-auto">
              <a href="#my-home-showcase">{t("pub.home.v2.cta_secondary")}</a>
            </Button>
          </div>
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
          <ul className="space-y-5 sm:space-y-7">
            {benefits.map((benefit) => (
              <li key={benefit.title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-surface-warm text-sucasa-orange [&_svg]:h-5 [&_svg]:w-5">{benefit.icon}</span>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold leading-snug text-sucasa-navy sm:text-2xl">{benefit.title}</h2>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground sm:text-base">{benefit.body}</p>
                </div>
              </li>
            ))}
          </ul>
          <Button asChild size="lg" className="mt-7 h-12 w-full rounded-full px-7 shadow-elevated sm:w-auto">
            <Link to="/onboarding">{t("pub.home.v2.cta_primary")} <ArrowRight /></Link>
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
      <div className="mx-auto max-w-6xl rounded-2xl bg-sucasa-navy px-6 py-12 text-center text-primary-foreground shadow-elevated sm:px-12 sm:py-16">
        <ChartNoAxesCombined className="mx-auto h-7 w-7 text-sucasa-orange" />
        <h2 className="mx-auto mt-5 max-w-3xl whitespace-pre-line text-4xl font-semibold leading-tight sm:text-5xl">{t("pub.home.final.title")}</h2>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-primary-foreground/75 sm:text-base">{t("pub.home.final.sub")}</p>
        <Button asChild size="lg" className="mt-8 h-12 rounded-full bg-sucasa-orange px-7 text-sucasa-orange-foreground hover:bg-sucasa-orange/90">
          <Link to="/onboarding">{t("pub.home.v2.cta_primary")}<ArrowRight /></Link>
        </Button>
      </div>
    </section>
  );
}