// Illustrative arithmetic only. No conversion assumptions or contact data.
export function grossValue(amount: string, rate: string, deals: string, unit: "percent" | "bps") {
  if (![amount, rate, deals].every((s) => /^\d+(\.\d+)?$/.test(s))) return null;
  const n = Number(deals),
    base = Number(amount),
    share = Number(rate) / (unit === "bps" ? 10000 : 100);
  if (!Number.isSafeInteger(n) || n < 1 || base <= 0 || share < 0 || share > 1) return null;
  const cents = Math.round(base * share * n * 100);
  return Number.isSafeInteger(cents) ? cents / 100 : null;
}
