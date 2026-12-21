import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { FIRST_RUN_GOALS } from "@/lib/first-run";
import { GOALS_MEMORY_KEY, goalsValueText, parseGoalsDetail, type GoalsRecord } from "@/lib/homeowner-goals";

/** The signed-in homeowner's saved goals (owner-only row; never another user's). */
export const getMyGoals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GoalsRecord> => {
    const { data, error } = await context.supabase
      .from("home_memory")
      .select("detail")
      .eq("user_id", context.userId)
      .eq("memory_key", GOALS_MEMORY_KEY)
      .maybeSingle();
    if (error) throw new Error("Could not load goals");
    return parseGoalsDetail(data?.detail);
  });

export const saveMyGoals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        goals: z.array(z.enum(FIRST_RUN_GOALS)).max(8),
        completedAt: z.string().max(40).nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<GoalsRecord> => {
    const record = parseGoalsDetail({
      goals: data.goals,
      status: data.goals.length ? "answered" : "skipped",
      completedAt: data.completedAt,
    });
    const { error } = await context.supabase.from("home_memory").upsert(
      {
        user_id: context.userId,
        kind: "goal",
        memory_key: GOALS_MEMORY_KEY,
        label: "Homeowner goals",
        value: goalsValueText(record),
        detail: { ...record, updatedAt: new Date().toISOString() },
        source: "homeowner",
        confidence: 1,
      },
      { onConflict: "user_id,memory_key" },
    );
    if (error) throw new Error("Could not save goals");
    return record;
  });
