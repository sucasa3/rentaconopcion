import { createFileRoute } from "@tanstack/react-router";
import { ChristmasOfferPage } from "@/components/christmas-offer";
import { offerHead } from "@/lib/christmas-offer-content";

export const Route = createFileRoute("/christmas-gift")({
  head: () => offerHead({
    path: "/christmas-gift",
    title: "A Christmas gift for your agent partners and past buyers — SuCasa for Closing Firms",
    description: "Title companies and closing attorneys can offer past buyers a SuCasa Home Profile and invite agent partners to do the same. SuCasa helps prepare the campaign.",
  }),
  component: () => <ChristmasOfferPage audience="closing" />,
});
