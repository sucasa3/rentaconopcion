import { createFileRoute } from "@tanstack/react-router";
import { ChristmasOfferPage } from "@/components/christmas-offer";
import { offerHead } from "@/lib/christmas-offer-content";

export const Route = createFileRoute("/christmas-gift")({
  head: () => offerHead({
    path: "/christmas-gift",
    title: "A Christmas gift for your past buyers — SuCasa for Closing Firms",
    description: "Title companies and closing attorneys can give past buyers a bilingual SuCasa Home Profile. Agent participation is optional, and SuCasa manages the setup.",
  }),
  component: () => <ChristmasOfferPage audience="closing" />,
});
