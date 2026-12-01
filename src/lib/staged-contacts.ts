import { normalizeReverseEmail, normalizeReversePhone } from "./batchdata-reverse";

/**
 * Retained contacts without a property ("contact only"). Pure validation shared by the
 * edit dialog and the server: every supplied identifier must be valid — nothing is dropped.
 */
export type ContactEditCode =
  | "name_required" | "invalid_phone" | "invalid_email" | "multiple_emails" | "identifier_required"
  | "contact_not_found" | "contact_not_editable" | "duplicate_contact" | "save_failed";

export type ContactEditResult =
  | { ok: true; name: string; phone: string | null; email: string | null }
  | { ok: false; code: ContactEditCode };

export function validateContactEdit(input: { name: string; phone: string; email: string }): ContactEditResult {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, code: "name_required" };
  let phone: string | null = null;
  if (input.phone.trim()) {
    const p = normalizeReversePhone(input.phone);
    if (!p.ok) return { ok: false, code: "invalid_phone" };
    phone = p.phone;
  }
  let email: string | null = null;
  const rawEmail = input.email.trim();
  if (rawEmail) {
    if ((rawEmail.match(/@/g) ?? []).length > 1 || /[,;]/.test(rawEmail)) return { ok: false, code: "multiple_emails" };
    const e = normalizeReverseEmail(rawEmail);
    if (!e.ok) return { ok: false, code: "invalid_email" };
    email = e.email;
  }
  if (!phone && !email) return { ok: false, code: "identifier_required" };
  return { ok: true, name, phone, email };
}

export const CONTACT_EDIT_MESSAGES: Record<ContactEditCode, { en: string; es: string }> = {
  name_required: { en: "Enter a name.", es: "Escribe un nombre." },
  invalid_phone: { en: "Enter a valid 10-digit US phone number, or leave it empty.", es: "Escribe un teléfono de EE. UU. válido de 10 dígitos, o déjalo vacío." },
  invalid_email: { en: "Enter one valid email address, or leave it empty.", es: "Escribe un correo válido, o déjalo vacío." },
  multiple_emails: { en: "Keep only one email address for this contact.", es: "Deja solo un correo para este contacto." },
  identifier_required: { en: "Keep at least a phone number or an email.", es: "Conserva al menos un teléfono o un correo." },
  contact_not_found: { en: "You can't edit this contact.", es: "No puedes editar este contacto." },
  contact_not_editable: { en: "This contact already has a property linked and can't be edited here.", es: "Este contacto ya tiene una propiedad vinculada y no se puede editar aquí." },
  duplicate_contact: { en: "Another contact in this book already uses that phone or email.", es: "Otro contacto de esta cartera ya usa ese teléfono o correo." },
  save_failed: { en: "Couldn't save. Nothing was changed.", es: "No se pudo guardar. No se cambió nada." },
};

export type ContactOnlyRow = {
  id: string; batchId: string; name: string; phone: string | null; email: string | null;
  edited: boolean; canEdit: boolean; searchCount: number;
};

const onlyDigits = (v: string) => v.replace(/\D/g, "");

/** Search text only — segment chips, status filters and paging belong to homes, not to these contacts. */
export function matchContactOnly(rows: ContactOnlyRow[], query: string): ContactOnlyRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  const qd = onlyDigits(q);
  return rows.filter((c) => c.name.toLowerCase().includes(q) || (c.email ?? "").toLowerCase().includes(q)
    || (qd.length >= 3 && onlyDigits(c.phone ?? "").includes(qd)));
}

/**
 * One results area for a roster: homes that pass the search and filters, plus retained contacts
 * that pass the search. Contacts are never added to the home count, and "nothing found" is only
 * true when neither list has a match.
 */
export function rosterResults(propertyMatches: number, contacts: ContactOnlyRow[], query: string) {
  const searching = query.trim().length > 0;
  const contactMatches = matchContactOnly(contacts, query);
  return {
    searching,
    contactMatches,
    /** Matching contacts sit directly under the search box while searching, under the list otherwise. */
    contactsFirst: searching && contactMatches.length > 0,
    showNoMatch: propertyMatches === 0 && (!searching || contactMatches.length === 0),
  };
}
