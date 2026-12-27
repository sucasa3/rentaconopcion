/** Display-only scenario. Never a lender offer, approval, or eligibility signal. */
export function homeownerCashOutIllustration(input: {
  value: number | null;
  balance: number | null;
  equityState: "known" | "paid_off" | "if_paid_off" | "unknown";
}): number | null {
  const { value, balance, equityState } = input;
  if (equityState !== "known" && equityState !== "paid_off") return null;
  if (value == null || !Number.isFinite(value) || value <= 0 ||
      balance == null || !Number.isFinite(balance) || balance < 0) return null;
  return Math.max(0, Math.round(value * 0.8 - balance));
}
