import { ProfessionalBenefits } from "@/components/professional-benefits";
import "@/components/professional-landing.css";
import { ProfessionalStory } from "@/components/professional-story";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, ChevronRight } from "lucide-react";
import { FourAnswers, TrustStatement } from "@/components/professional-public";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getAgentAttribution } from "@/lib/agent-funnel";
import { recordPublicAgentEvent } from "@/lib/agent-funnel.functions";
import { useLanguage } from "@/lib/i18n";

export const Route = createFileRoute("/agents/")({
  head: () => ({ meta: [
    { title: "SuCasa for Agents — Find Buyers and Sellers in Your Database" },
    { name: "description", content: "Spot buying and selling signals among past clients and leads. See who to call, why now and how to start the conversation." },
    { property: "og:title", content: "SuCasa for Agents — Find Buyers and Sellers in Your Database" },
    { property: "og:description", content: "Spot buying and selling signals among past clients and leads. See who to call, why now and how to start the conversation." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "index,follow" },
  ], links: [{ rel: "canonical", href: "https://sucasa.com/agents" }] }),
  component: AgentsLandingPage,
});

type Action = "agent_start_clicked" | "agent_pricing_clicked" | "agent_deck_viewed" | "agent_signin_clicked";

function AgentsLandingPage() {
  const { t } = useLanguage();
  const record = useServerFn(recordPublicAgentEvent);
  const track = (action: Action) => void record({ data: { action, ...getAgentAttribution() } });
  useEffect(() => { void record({ data: { action: "agent_landing_view", ...getAgentAttribution() } }); }, [record]);
  return <div className="min-h-screen overflow-x-hidden bg-background text-foreground"><SiteHeader /><main className="pro-landing">
    <ProfessionalStory role="agent" start={<Button asChild size="lg" className="min-h-12 bg-sucasa-orange text-sucasa-orange-foreground hover:bg-sucasa-orange/90"><Link to="/agent-start" search={{ source: "agents_hero" }} onClick={() => track("agent_start_clicked")}>Discover my opportunities free <ArrowRight /></Link></Button>} links={<>
      <Button asChild size="lg" variant="outline" className="min-h-12"><Link to="/agents/pricing" onClick={() => track("agent_pricing_clicked")}>{t("pub.agents.cta_pricing")}</Link></Button>
      <Link to="/agent-start" search={{ source: "agents_signin" }} onClick={() => track("agent_signin_clicked")} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary">{t("pub.agents.signin")} <ChevronRight className="h-4 w-4" /></Link>
    </>} />
    <FourAnswers audience="agent" />
    <ProfessionalBenefits role="agent" />
    <TrustStatement kind="agent" />
    <section className="bg-sucasa-navy py-12 text-primary-foreground sm:py-16"><div className="mx-auto grid max-w-6xl gap-6 px-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
      <div><p className="text-sm font-semibold text-sucasa-orange">{t("pub.agents.final_eyebrow")}</p><h2 className="mt-2 text-3xl font-semibold sm:text-4xl">{t("pub.agents.final_title")}</h2><p className="mt-3 max-w-2xl text-primary-foreground/70">{t("pub.agents.final_sub")}</p></div>
      <div className="flex flex-col gap-3 sm:flex-row"><Button asChild size="lg" className="min-h-12 bg-sucasa-orange text-sucasa-orange-foreground hover:bg-sucasa-orange/90"><Link to="/agents/pricing" onClick={() => track("agent_pricing_clicked")}>{t("pub.agents.final_cta")} <ArrowRight /></Link></Button><Button asChild size="lg" variant="outline" className="min-h-12 border-primary-foreground/25 bg-transparent text-primary-foreground hover:bg-primary-foreground/10"><Link to="/agent-start" search={{ source: "agents_final" }} onClick={() => track("agent_start_clicked")}>{t("pub.agents.final_free")}</Link></Button></div>
    </div></section>
  </main><SiteFooter /></div>;
}
