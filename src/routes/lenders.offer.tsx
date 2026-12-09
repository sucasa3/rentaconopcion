import { createFileRoute } from "@tanstack/react-router";
import { ChristmasOfferPage } from "@/components/christmas-offer";
import { christmasPackagesQuery } from "@/components/christmas-packages";
import { offerHead } from "@/lib/christmas-offer-content";

export const Route = createFileRoute("/lenders/offer")({
  // Set when a buyer comes back from the payment page without paying.
  validateSearch: (search: Record<string, unknown>): { checkout?: string } =>
    search["checkout"] === "cancelled" ? { checkout: "cancelled" } : {},
  loader: ({ context }) => context.queryClient.ensureQueryData(christmasPackagesQuery),
  head: () => offerHead({
    path: "/lenders/offer",
    title: "A Christmas gift for your agent partners and past borrowers — SuCasa for Lenders",
    description: "Give past borrowers a SuCasa Home Profile in your branch’s name and invite your agent partners to offer the same gift to their clients.",
  }),
  component: () => <ChristmasOfferPage audience="lender" />,
});
