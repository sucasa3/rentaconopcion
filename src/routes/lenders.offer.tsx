import { createFileRoute } from "@tanstack/react-router";
import { ChristmasOfferPage } from "@/components/christmas-offer";
import { offerHead } from "@/lib/christmas-offer-content";

export const Route = createFileRoute("/lenders/offer")({
  head: () => offerHead({
    path: "/lenders/offer",
    title: "A Christmas gift for your past borrowers — SuCasa for Lenders",
    description: "Give your past borrowers a bilingual SuCasa Home Profile in your branch’s name. Agent partners can take part, and SuCasa handles the setup.",
  }),
  component: () => <ChristmasOfferPage audience="lender" />,
});
