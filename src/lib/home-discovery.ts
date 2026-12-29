import type { HomeScoreResult } from "./home-score";
import type { HomeRecord } from "./home-record";

// Both addresses are assembled from the same four profile fields. Never
// substitute the cached response's own address for the active profile.
export function activeHome<T extends { address?: string | null }>(
  address: string | null,
  cached: T | null,
): T | null {
  return address?.trim() && address === cached?.address ? cached : null;
}

export function discoveryFacts(record: HomeRecord | null) {
  const { yearBuilt, sqft, lastSalePrice } = record?.property ?? {};
  const positive = (n: number | null | undefined) =>
    n != null && Number.isFinite(n) && n > 0 ? n : null;
  return {
    year:
      yearBuilt &&
      Number.isInteger(yearBuilt) &&
      yearBuilt > 0 &&
      yearBuilt <= new Date().getFullYear()
        ? yearBuilt
        : null,
    area: positive(sqft),
    sale: positive(lastSalePrice),
    permits: record?.physical.permits.length || null,
  };
}

export function needsScoreEvidence(score: HomeScoreResult | null) {
  return !score || (score.explain.known === 0 && score.explain.findings === 0);
}
