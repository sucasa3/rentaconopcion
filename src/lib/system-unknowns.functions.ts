import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { profilePropertyKey } from "@/lib/homeowner-facts.server";
import { SYSTEM_UNKNOWNS_KEY, parseSystemUnknowns, withSystemUnknown } from "@/lib/system-unknowns";

type Ctx = { supabase: typeof import("@/integrations/supabase/client").supabase; userId: string };

/** The home is always the one on the caller's own profile, never sent by the browser. */
async function load(context: Ctx) {
  const [{ data: profile }, { data: row, error }] = await Promise.all([
    context.supabase.from("profiles").select("address, city, state, zip").eq("id", context.userId).maybeSingle(),
    context.supabase
      .from("home_memory")
      .select("detail")
      .eq("user_id", context.userId)
      .eq("memory_key", SYSTEM_UNKNOWNS_KEY)
      .maybeSingle(),
  ]);
  return { propertyKey: profile ? profilePropertyKey(profile) : null, detail: row?.detail ?? null, error };
}

/** Systems the signed-in homeowner answered "I don't know" for, at their current home. */
export const getMySystemUnknowns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<string[]> => {
    const { propertyKey, detail, error } = await load(context as Ctx);
    if (error) throw new Error("Could not load answers");
    return parseSystemUnknowns(detail, propertyKey);
  });

/** Save "I don't know" for one system of the caller's home, or clear it once they give an answer. */
export const setSystemUnknown = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ componentKey: z.string().min(1).max(40), unknown: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }): Promise<string[]> => {
    const { propertyKey, detail, error: readError } = await load(context as Ctx);
    if (readError || !propertyKey) throw new Error("Could not save answer");
    const next = withSystemUnknown(detail, propertyKey, data.componentKey, data.unknown);
    const keys = parseSystemUnknowns(next, propertyKey);
    if (data.unknown && !keys.includes(data.componentKey)) throw new Error("Unknown system");
    const { error } = await context.supabase.from("home_memory").upsert(
      {
        user_id: context.userId,
        kind: "fact",
        memory_key: SYSTEM_UNKNOWNS_KEY,
        label: "System ages the homeowner does not know",
        value: keys.join(", "),
        detail: { ...next, updatedAt: new Date().toISOString() },
        source: "homeowner",
        confidence: 1,
      },
      { onConflict: "user_id,memory_key" },
    );
    if (error) throw new Error("Could not save answer");
    return keys;
  });
