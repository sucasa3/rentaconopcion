import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { FACT_FIELDS, validFactValue } from "@/lib/homeowner-facts";
import { profilePropertyKey, saveHomeownerFactAtomic } from "@/lib/homeowner-facts.server";

const SaveInput = z.object({
  field: z.enum(FACT_FIELDS),
  /** null removes the homeowner's answer for this field */
  value: z.union([z.number(), z.boolean(), z.null()]),
});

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
      const value = data.value === null ? null : validFactValue(data.field, data.value);
      if (data.value !== null && value === null) return { ok: false as const, reason: "invalid" as const };
      const saved = await saveHomeownerFactAtomic(context.supabase, data.field, value);
      if (!saved) return { ok: false as const, reason: "unavailable" as const };
      return { ok: true as const };
    } catch {
      return { ok: false as const, reason: "unavailable" as const };
    }
  });
