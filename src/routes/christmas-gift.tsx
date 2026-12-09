import { createFileRoute } from "@tanstack/react-router";
import { ChristmasOfferPage } from "@/components/christmas-offer";
import { christmasPackagesQuery } from "@/components/christmas-packages";
import { offerHead } from "@/lib/christmas-offer-content";

export const Route = createFileRoute("/christmas-gift")({
  // Set when a buyer comes back from the payment page without paying.
  validateSearch: (search: Record<string, unknown>): { checkout?: string } =>
    search["checkout"] === "cancelled" ? { checkout: "cancelled" } : {},
  loader: ({ context }) => context.queryClient.ensureQueryData(christmasPackagesQuery),
  head: () => offerHead({
    path: "/christmas-gift",
    title: "A Christmas gift for your agent partners and past buyers — SuCasa for Closing Firms",
    description: "Title companies and closing attorneys can offer past buyers a SuCasa Home Profile and invite agent partners to do the same. SuCasa helps prepare the campaign.",
  }),
  component: () => <ChristmasOfferPage audience="closing" />,
});
