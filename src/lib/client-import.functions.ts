import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const text = (n: number) => z.string().max(n);

/** Read-only check of a prepared list against the caller's own book, before anything is saved. */
export const previewClientImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      portfolioId: z.string().uuid(),
      workspace: z.enum(["agent", "lender"]),
      rows: z.array(z.object({
        row: z.number().int().min(1), address: text(240), city: text(120), state: text(40), zip: text(20), email: text(200), phone: text(40),
      })).max(2000),
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { assertPersonalBook } = await import("./personal-book");
    await assertPersonalBook(context.supabase, context.userId, data.portfolioId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { previewClientImport: run } = await import("./client-import.server");
    return run({ admin: supabaseAdmin, userDb: context.supabase, userId: context.userId, portfolioId: data.portfolioId, workspace: data.workspace, rows: data.rows });
  });
