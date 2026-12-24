import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SYSTEM_UNKNOWNS_KEY, parseSystemUnknowns } from "@/lib/system-unknowns";

/** Systems the signed-in homeowner answered "I don't know" for (owner-only row). */
export const getMySystemUnknowns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<string[]> => {
    const { data, error } = await context.supabase
      .from("home_memory")
      .select("detail")
      .eq("user_id", context.userId)
      .eq("memory_key", SYSTEM_UNKNOWNS_KEY)
      .maybeSingle();
    if (error) throw new Error("Could not load answers");
    return parseSystemUnknowns(data?.detail);
  });

export const markSystemUnknown = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ componentKey: z.string().min(1).max(40) }).parse(input))
  .handler(async ({ data, context }): Promise<string[]> => {
    const { data: row, error: readError } = await context.supabase
      .from("home_memory")
      .select("detail")
      .eq("user_id", context.userId)
      .eq("memory_key", SYSTEM_UNKNOWNS_KEY)
      .maybeSingle();
    if (readError) throw new Error("Could not save answer");
    const keys = parseSystemUnknowns({ keys: [...parseSystemUnknowns(row?.detail), data.componentKey] });
    if (!keys.includes(data.componentKey)) throw new Error("Unknown system");
    const { error } = await context.supabase.from("home_memory").upsert(
      {
        user_id: context.userId,
        kind: "fact",
        memory_key: SYSTEM_UNKNOWNS_KEY,
        label: "System ages the homeowner does not know",
        value: keys.join(", "),
        detail: { keys, updatedAt: new Date().toISOString() },
        source: "homeowner",
        confidence: 1,
      },
      { onConflict: "user_id,memory_key" },
    );
    if (error) throw new Error("Could not save answer");
    return keys;
  });
