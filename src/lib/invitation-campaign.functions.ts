import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { INVITATION_COPY_VERSION, parseRecipientLines } from "./invitation-campaign";

// Internal admin tools for invitation campaigns. Nothing here sends a message.
async function adminClient(supabase: any, userId: string) {
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!isAdmin) throw new Error("Forbidden: admin access required");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

export type InvitationSummary = {
  imported_rows: number; unique_households: number; capacity: number; remaining: number;
  by_status: Record<string, number>; by_source: Record<string, number>; reasons: Record<string, number>;
  invitations_accepted: number; reminders_accepted: number; claims: number; activations: number;
};

export const listInvitationCampaigns = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await adminClient(context.supabase, context.userId);
    const { data: rows } = await admin.from("invitation_campaigns")
      .select("id, name, state, household_capacity, sender_name, reply_to_email, language, copy_version, approved_at, invitation_firms(name)")
      .order("created_at", { ascending: false });
    return Promise.all(((rows ?? []) as any[]).map(async (c) => {
      const [{ data: summary }, { data: recipients }] = await Promise.all([
        admin.rpc("invitation_campaign_summary", { _campaign_id: c.id }),
        admin.from("invitation_recipients").select("id, recipient_name, email, source_type, status, reason")
          .eq("campaign_id", c.id).order("created_at", { ascending: false }).limit(200),
      ]);
      return {
        id: c.id as string, name: c.name as string, firmName: (c.invitation_firms?.name ?? "") as string,
        state: c.state as "draft" | "approved" | "paused", capacity: c.household_capacity as number,
        senderName: (c.sender_name ?? "") as string, replyTo: (c.reply_to_email ?? "") as string,
        language: c.language as "en" | "es" | "recipient", copyVersion: (c.copy_version ?? null) as string | null,
        approvedAt: (c.approved_at ?? null) as string | null,
        summary: summary as InvitationSummary,
        recipients: ((recipients ?? []) as any[]).map((r) => ({
          id: r.id as string, name: (r.recipient_name ?? "") as string, email: (r.email ?? "") as string,
          source: r.source_type as "firm" | "agent", status: r.status as string, reason: (r.reason ?? null) as string | null,
        })),
      };
    }));
  });

export const createInvitationCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    firmName: z.string().trim().min(2).max(120), name: z.string().trim().min(2).max(120), capacity: z.number().int().min(1).max(100000),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const admin = await adminClient(context.supabase, context.userId);
    const { data: existing } = await admin.from("invitation_firms").select("id").ilike("name", data.firmName).limit(1).maybeSingle();
    let firmId = existing?.id as string | undefined;
    if (!firmId) {
      const { data: firm, error } = await admin.from("invitation_firms").insert({ name: data.firmName }).select("id").single();
      if (error || !firm) throw new Error("Couldn't save the firm.");
      firmId = firm.id;
    }
    // Always a draft: the database ignores any other starting state.
    const { error } = await admin.from("invitation_campaigns").insert({
      firm_id: firmId, name: data.name, household_capacity: data.capacity, created_by: context.userId, copy_version: INVITATION_COPY_VERSION,
    });
    if (error) throw new Error("Couldn't create the campaign.");
    return { ok: true as const };
  });

/** Saving different sending details returns an approved campaign to draft (database rule). */
export const saveInvitationDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    id: z.string().uuid(), senderName: z.string().trim().min(2).max(120), replyTo: z.string().trim().email().max(200),
    language: z.enum(["en", "es", "recipient"]),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const admin = await adminClient(context.supabase, context.userId);
    const { error } = await admin.from("invitation_campaigns").update({
      sender_name: data.senderName, reply_to_email: data.replyTo.toLowerCase(), language: data.language, copy_version: INVITATION_COPY_VERSION,
    }).eq("id", data.id);
    if (error) throw new Error("Couldn't save the sending details.");
    return { ok: true as const };
  });

export const setInvitationState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid(), state: z.enum(["approved", "paused"]) }).parse(i))
  .handler(async ({ data, context }) => {
    const admin = await adminClient(context.supabase, context.userId);
    const { data: cur } = await admin.from("invitation_campaigns").select("state").eq("id", data.id).maybeSingle();
    if (!cur) throw new Error("Campaign not found.");
    const patch = data.state === "approved" && cur.state === "draft" ? { state: "approved", approved_by: context.userId } : { state: data.state };
    const { error } = await admin.from("invitation_campaigns").update(patch).eq("id", data.id);
    if (error) throw new Error(/required before approval|not been approved/.test(error.message ?? "") ? "Save the sender name and reply address, then approve." : "Couldn't update the campaign.");
    return { ok: true as const };
  });

/** Firm route. Rows are stored in the campaign only: no client book, no lookups, no messages. */
export const importFirmList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid(), text: z.string().min(3).max(400000) }).parse(i))
  .handler(async ({ data, context }) => {
    const admin = await adminClient(context.supabase, context.userId);
    const { importFirmRecipients } = await import("./invitation-campaign.server");
    const rows = parseRecipientLines(data.text);
    if (!rows.length) throw new Error("No rows found.");
    const out = await importFirmRecipients(admin, data.id, rows);
    return { rows: rows.length, ...out };
  });

/** Uploaded homeowner list, one batch at a time. Same campaign-only intake: no client book, no lookups, no messages. */
const uploadCell = z.string().max(300).nullish();
export const importFirmUploadRows = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    id: z.string().uuid(),
    rows: z.array(z.object({
      name: uploadCell, email: uploadCell, address: uploadCell, city: uploadCell, state: uploadCell, zip: uploadCell, language: uploadCell,
    })).min(1).max(100),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const admin = await adminClient(context.supabase, context.userId);
    const { importFirmUploadBatch } = await import("./invitation-campaign.server");
    return importFirmUploadBatch(admin, data.id, data.rows);
  });
