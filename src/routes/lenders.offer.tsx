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
    title: "Help your past borrowers plan their next chapter in 2027 — SuCasa for Lenders",
    description: "Give past borrowers a SuCasa Home Profile from your branch to understand their home, confirm system updates, set priorities and plan what comes next.",
  }),
  component: () => <ChristmasOfferPage audience="lender" />,
});
