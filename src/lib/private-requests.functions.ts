import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { topics } from "./private-requests";

export const getRequestOptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { myRequestOptions } = await import("./private-requests.server");
    return myRequestOptions(supabaseAdmin, context.userId);
  });

export const requestHelp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    source_kind: z.enum(["gift", "client"]), source_id: z.string().uuid(),
    recipient_id: z.string().uuid(), org_id: z.string().uuid(),
    topic: z.enum(topics), consent: z.literal(true),
  }).strict().parse(i))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendTopic } = await import("./private-requests.server");
    return sendTopic(supabaseAdmin, context.userId, data);
  });

export const withdrawHelp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { withdrawTopic } = await import("./private-requests.server");
    return withdrawTopic(supabaseAdmin, context.userId, data.id);
  });

export const getHelpInbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    workspace: z.enum(["agent", "lender"]), orgId: z.string().uuid().optional(),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { myInbox } = await import("./private-requests.server");
    return myInbox(supabaseAdmin, context.userId, data.workspace, data.orgId);
  });
