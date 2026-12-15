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
    title: "Give your past clients a clearer picture of their home in 2027 — SuCasa for Closing Firms",
    description: "Title companies and closing attorneys can give past clients a SuCasa Home Profile to understand their home, confirm system updates, set priorities and plan what comes next.",
  }),
  component: () => <ChristmasOfferPage audience="closing" />,
});
