import { validateContactEdit, type ContactEditCode, type ContactEditResult } from "./staged-contacts";

const RPC_CODES: ContactEditCode[] = ["contact_not_found", "contact_not_editable", "duplicate_contact", "name_required", "invalid_phone", "invalid_email", "identifier_required"];

/**
 * Corrects one retained contact in place. The database rule decides who may edit (the person the
 * book is assigned to), keeps the uploaded values and the search history, and starts nothing:
 * no search, no property lookup, no spending.
 */
export async function updateStagedContact(admin: any, actor: string, input: { stagedId: string; name: string; phone: string; email: string }): Promise<ContactEditResult> {
  const valid = validateContactEdit(input);
  // Invalid input still reaches the database rule, with an empty name it always refuses, so the
  // permission check answers first and nothing invalid can ever be saved.
  const { data, error } = await admin.rpc("update_staged_contact", {
    p_staged: input.stagedId, p_actor: actor,
    p_name: valid.ok ? valid.name : "", p_phone: valid.ok ? valid.phone ?? "" : "", p_email: valid.ok ? valid.email ?? "" : "",
  });
  if (error) {
    const message = String(error.message ?? "");
    const code = RPC_CODES.find((c) => message.includes(c)) ?? "save_failed";
    if (code === "contact_not_found" || code === "contact_not_editable") return { ok: false, code };
    return { ok: false, code: valid.ok ? code : valid.code };
  }
  if (!valid.ok || !data) return { ok: false, code: "save_failed" };
  return { ok: true, name: data.name, phone: data.phone ?? null, email: data.email ?? null };
}
