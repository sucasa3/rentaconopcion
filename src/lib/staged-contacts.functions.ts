import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Edit a contact that has no property linked. Saving never searches, enriches or spends. */
export const updateContactOnly = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ stagedId: z.string().uuid(), name: z.string().max(160),
    phone: z.string().max(40), email: z.string().max(320) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { updateStagedContact } = await import("./staged-contacts.server");
    return updateStagedContact(supabaseAdmin, context.userId, data);
  });
