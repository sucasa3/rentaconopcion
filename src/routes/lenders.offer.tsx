import { createFileRoute } from "@tanstack/react-router";
import { ChristmasOfferPage } from "@/components/christmas-offer";
import { offerHead } from "@/lib/christmas-offer-content";

export const Route = createFileRoute("/lenders/offer")({
  head: () => offerHead({
    path: "/lenders/offer",
    title: "A Christmas gift for your agent partners and past borrowers — SuCasa for Lenders",
    description: "Give past borrowers a SuCasa Home Profile in your branch’s name and invite your agent partners to offer the same gift to their clients.",
  }),
  component: () => <ChristmasOfferPage audience="lender" />,
});
