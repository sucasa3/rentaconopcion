import { DiscoveryLanguage } from "@/lib/i18n";
import { GiftInviteCard } from "@/components/gift-invite-card";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BusinessShell } from "@/components/business-shell";
import { BusinessDashboard } from "@/components/business-dashboard";
import { LenderToday } from "@/components/lender-today";
import { LenderBook } from "@/components/lender-book";
import { LenderCommandCenter } from "@/components/lender-command-center";
import { DailyReadPreference } from "@/components/daily-read-preference";
import { getBusinessOverview } from "@/lib/business.functions";

export const Route = createFileRoute("/_authenticated/lender/")({
  head: () => ({
    meta: [
      { title: "Lender Dashboard — SuCasa" },
      {
        name: "description",
        content:
          "Who to contact today, why now, and what to say — for the homeowners you have a relationship with.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Lender Today — SuCasa" },
      { property: "og:description", content: "Your homeowner relationships, next conversations, and branch activity." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <DiscoveryLanguage><LenderHome /></DiscoveryLanguage>,
});

function LenderHome() {
  const overviewFn = useServerFn(getBusinessOverview);
  const { data } = useQuery({
    queryKey: ["business-overview", "lender"],
    queryFn: () => overviewFn({ data: { orgType: "lender" } }),
    staleTime: 60_000,
  });

  const orgId = (data as any)?.org?.id ?? (data as any)?.orgs?.[0]?.id ?? null;

  return (
    <BusinessShell kind="lender" bookId={data?.personalBookId ?? null} isManager={data?.isManager}>
      <LenderToday />
      <div className="px-4 pt-4 sm:px-5">
        <GiftInviteCard workspace="lender" orgId={orgId} />
      </div>
      <LenderBook />
      <LenderCommandCenter />
      <BusinessDashboard kind="lender" isManager={data?.isManager} showQueue={false} showHeader={false} />
      {orgId && (
        <div className="px-4 pb-6 sm:px-5">
          <DailyReadPreference orgId={orgId} audience="lender" />
        </div>
      )}
    </BusinessShell>
  );
}

