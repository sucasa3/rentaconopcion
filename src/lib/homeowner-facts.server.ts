/**
 * Reads and writes the homeowner's own financial figures as the signed-in
 * homeowner (row-level security applies). The property key is always derived
 * from the caller's own profile, never taken from the browser.
 */
import { BOOLEAN_FACTS, FACT_FIELDS, propertyKey, type FactField, type HomeownerFacts } from "@/lib/homeowner-facts";

const TABLE = "homeowner_financial_facts";

// The table is not in the generated types until it has been added.
type Row = { field: string; value_numeric: number | string | null; value_bool: boolean | null; confirmed_at: string };
type Result<T> = Promise<{ data: T | null; error: { message: string } | null }>;
type Query = {
  select: (cols: string) => Query;
  eq: (col: string, value: string) => Query;
  in: (col: string, values: string[]) => Query;
  delete: () => Query;
  upsert: (row: Record<string, unknown>, opts: { onConflict: string }) => Result<unknown>;
  then: Result<Row[]>["then"];
};
type Db = { from: (table: string) => Query };

export function profilePropertyKey(profile: { address?: string | null; city?: string | null; state?: string | null; zip?: string | null }): string | null {
  if (!profile.address) return null;
  const key = propertyKey([profile.address, profile.city, profile.state, profile.zip]);
  return key.length >= 3 ? key : null;
}

/** Never throws: a missing table or failed read means "no homeowner figures yet". */
export async function readHomeownerFacts(
  supabase: unknown,
  userId: string,
  key: string | null,
): Promise<{ facts: HomeownerFacts; available: boolean }> {
  if (!key) return { facts: {}, available: true };
  try {
    const { data, error } = await (supabase as Db)
      .from(TABLE)
      .select("field, value_numeric, value_bool, confirmed_at")
      .eq("user_id", userId)
      .eq("property_key", key);
    if (error) return { facts: {}, available: false };
    const facts: HomeownerFacts = {};
    for (const row of data ?? []) {
      if (!(FACT_FIELDS as readonly string[]).includes(row.field)) continue;
      const field = row.field as FactField;
      const value = BOOLEAN_FACTS.includes(field) ? row.value_bool : row.value_numeric == null ? null : Number(row.value_numeric);
      if (value == null || (typeof value === "number" && !Number.isFinite(value))) continue;
      facts[field] = { value, confirmedAt: row.confirmed_at };
    }
    return { facts, available: true };
  } catch {
    return { facts: {}, available: false };
  }
}

export async function removeHomeownerFacts(supabase: unknown, userId: string, key: string, fields: FactField[]): Promise<boolean> {
  if (fields.length === 0) return true;
  const { error } = await (supabase as Db).from(TABLE).delete().eq("user_id", userId).eq("property_key", key).in("field", fields);
  return !error;
}

export async function writeHomeownerFact(
  supabase: unknown,
  userId: string,
  key: string,
  field: FactField,
  value: number | boolean,
): Promise<boolean> {
  const now = new Date().toISOString();
  const { error } = await (supabase as Db).from(TABLE).upsert(
    {
      user_id: userId,
      property_key: key,
      field,
      value_numeric: typeof value === "number" ? value : null,
      value_bool: typeof value === "boolean" ? value : null,
      source: "homeowner",
      confirmed_at: now,
      updated_at: now,
    },
    { onConflict: "user_id,property_key,field" },
  );
  return !error;
}
