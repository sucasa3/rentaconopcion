import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { FACT_FIELDS, validFactValue, type FactField } from "@/lib/homeowner-facts";
import { profilePropertyKey, removeHomeownerFacts, writeHomeownerFact } from "@/lib/homeowner-facts.server";

const SaveInput = z.object({
  field: z.enum(FACT_FIELDS),
  /** null removes the homeowner's answer for this field */
  value: z.union([z.number(), z.boolean(), z.null()]),
});

/** Answers that cannot both be true: saving one clears the other. */
const REPLACES: Partial<Record<FactField, FactField[]>> = {
  paid_off: ["property_debt", "mortgage_rate", "monthly_payment", "payment_includes_escrow"],
  property_debt: ["paid_off"],
};

/** Save, change or remove one figure for the caller's own home. */
export const saveMyFinancialFact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => SaveInput.parse(input))
  .handler(async ({ data, context }) => {
    const { data: profile } = await context.supabase
      .from("profiles")
      .select("address, city, state, zip")
      .eq("id", context.userId)
      .maybeSingle();
    const key = profile ? profilePropertyKey(profile) : null;
    if (!key) return { ok: false as const, reason: "no_address" as const };

    try {
      if (data.value === null) {
        const removed = await removeHomeownerFacts(context.supabase, context.userId, key, [data.field]);
        return removed ? { ok: true as const } : { ok: false as const, reason: "unavailable" as const };
      }
      const value = validFactValue(data.field, data.value);
      if (value === null) return { ok: false as const, reason: "invalid" as const };
      const saved = await writeHomeownerFact(context.supabase, context.userId, key, data.field, value);
      if (!saved) return { ok: false as const, reason: "unavailable" as const };
      // "Paid off" only replaces a debt figure when the answer is yes, and the reverse.
      const clears = data.field === "paid_off" && value !== true ? [] : (REPLACES[data.field] ?? []);
      await removeHomeownerFacts(context.supabase, context.userId, key, clears);
      return { ok: true as const };
    } catch {
      return { ok: false as const, reason: "unavailable" as const };
    }
  });
