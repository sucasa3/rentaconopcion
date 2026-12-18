/**
 * Figures a homeowner chooses to tell SuCasa about their own home. Optional,
 * one field at a time, private to the homeowner and the property, and kept
 * apart from provider records. Client-safe: types, validation and the
 * property key only.
 */

export const FACT_FIELDS = [
  "home_value",
  "paid_off",
  "property_debt",
  "mortgage_rate",
  "monthly_payment",
  "payment_includes_escrow",
  "annual_taxes",
  "annual_insurance",
  "monthly_hoa",
] as const;
export type FactField = (typeof FACT_FIELDS)[number];

export const BOOLEAN_FACTS: readonly FactField[] = ["paid_off", "payment_includes_escrow"];
export const PERCENT_FACTS: readonly FactField[] = ["mortgage_rate"];

export type HomeownerFact = { value: number | boolean; confirmedAt: string };
export type HomeownerFacts = Partial<Record<FactField, HomeownerFact>>;

const LIMITS: Partial<Record<FactField, [number, number]>> = {
  home_value: [10_000, 50_000_000],
  property_debt: [0, 50_000_000],
  mortgage_rate: [0, 25],
  monthly_payment: [0, 100_000],
  annual_taxes: [0, 1_000_000],
  annual_insurance: [0, 1_000_000],
  monthly_hoa: [0, 50_000],
};

/** A value fit to save, or null. Zero is a real answer; an empty field is not. */
export function validFactValue(field: FactField, value: unknown): number | boolean | null {
  if (BOOLEAN_FACTS.includes(field)) return typeof value === "boolean" ? value : null;
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const [min, max] = LIMITS[field] ?? [0, Number.MAX_SAFE_INTEGER];
  return value >= min && value <= max ? value : null;
}

/** One key per property, so a homeowner's figures never follow them to another home. */
export function propertyKey(parts: Array<string | null | undefined>): string {
  return parts
    .filter(Boolean)
    .join(", ")
    .toLowerCase()
    .replace(/[.,#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function factNumber(facts: HomeownerFacts | null | undefined, field: FactField): number | undefined {
  const v = facts?.[field]?.value;
  return typeof v === "number" ? v : undefined;
}
export function factFlag(facts: HomeownerFacts | null | undefined, field: FactField): boolean | undefined {
  const v = facts?.[field]?.value;
  return typeof v === "boolean" ? v : undefined;
}
