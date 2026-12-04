// Pure rules for invitation campaigns (shared by server code and tests).
// Fixed English/Spanish copy only — nothing here calls a model or a provider.
import { addressKey } from "./agent-discovery";

export const INVITATION_COPY_VERSION = "holiday-2026-v1";
export const REMINDER_AFTER_DAYS = 5;

export type IntakeRow = {
  name?: string | null; email?: string | null; address?: string | null;
  city?: string | null; state?: string | null; zip?: string | null; language?: string | null;
};

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Normalized identity keys. A household needs BOTH; either may be null for an incomplete row. */
export function recipientKeys(row: IntakeRow): { emailKey: string | null; addressKey: string | null; importKey: string } {
  const email = (row.email ?? "").trim().toLowerCase();
  const street = (row.address ?? "").trim();
  const placeholder = !street || /address\s+on\s+file/i.test(street);
  const emailKey = EMAIL.test(email) ? email : null;
  const addrKey = placeholder ? null : addressKey({ address: street, zip: row.zip ?? null, city: row.city ?? null, state: row.state ?? null });
  return { emailKey, addressKey: addrKey, importKey: `${email}|${addrKey ?? street.toLowerCase()}` };
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const COLUMNS = ["name", "email", "address", "city", "state", "zip", "language"] as const;

/** Rows pasted as "name, email, address, city, state, zip, language"; an optional header row sets the column order. */
export function parseRecipientLines(text: string): IntakeRow[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const first = splitCsvLine(lines[0] ?? "").map((c) => c.toLowerCase());
  const hasHeader = first.includes("email");
  const order: string[] = hasHeader ? first : [...COLUMNS];
  return lines.slice(hasHeader ? 1 : 0).map((line) => {
    const cells = splitCsvLine(line);
    const row: Record<string, string> = {};
    order.forEach((col, i) => { if ((COLUMNS as readonly string[]).includes(col)) row[col] = cells[i] ?? ""; });
    return row as IntakeRow;
  });
}

export type SendFacts = {
  campaignState: "draft" | "approved" | "paused";
  claimed: boolean;
  suppressed: boolean;
  /** Messages already counted against this person in the last 30 days (existing campaigns + this one). */
  monthlyCount: number;
  monthlyCap: number;
  invitation: { status: "pending" | "accepted" | "failed"; acceptedAt: string | null } | null;
  reminder: { status: "pending" | "accepted" | "failed" } | null;
  now: number;
};

export type SendStep = { action: "invitation" | "reminder" | "defer" | "none"; reason: string };

/**
 * What may happen next for one household. The existing monthly limit is never
 * bypassed: an exhausted allowance defers with a visible reason.
 */
export function nextInvitationStep(f: SendFacts): SendStep {
  if (f.campaignState !== "approved") return { action: "none", reason: f.campaignState === "paused" ? "campaign_paused" : "campaign_not_approved" };
  if (f.claimed) return { action: "none", reason: "claimed" };
  if (f.suppressed) return { action: "none", reason: "opted_out" };
  const capped = f.monthlyCount >= f.monthlyCap;
  if (!f.invitation) return capped ? { action: "defer", reason: "monthly_limit" } : { action: "invitation", reason: "ready" };
  if (f.invitation.status === "pending") return { action: "none", reason: "invitation_in_progress" };
  if (f.invitation.status === "failed") return { action: "none", reason: "invitation_failed_needs_review" };
  if (f.reminder) return { action: "none", reason: f.reminder.status === "failed" ? "reminder_failed_needs_review" : "complete" };
  const accepted = f.invitation.acceptedAt ? Date.parse(f.invitation.acceptedAt) : NaN;
  if (!Number.isFinite(accepted) || f.now - accepted < REMINDER_AFTER_DAYS * 86400000) return { action: "none", reason: "reminder_not_due" };
  return capped ? { action: "defer", reason: "monthly_limit" } : { action: "reminder", reason: "ready" };
}

export function copyLanguage(campaign: "en" | "es" | "recipient", recipient: string | null | undefined): "en" | "es" {
  if (campaign !== "recipient") return campaign;
  return recipient === "es" ? "es" : "en";
}

/** Fixed, versioned copy. The same text for every recipient apart from name, sender and link. */
export function invitationCopy(kind: "invitation" | "reminder", lang: "en" | "es", i: { firstName: string; senderName: string; url: string }) {
  const hi = i.firstName ? ` ${i.firstName}` : "";
  if (lang === "es") {
    return kind === "invitation"
      ? { subject: `Un regalo para tu hogar de parte de ${i.senderName}`, body: `Hola${hi}:\n\n${i.senderName} preparó para ti un Registro de Hogar gratuito en SuCasa para que sigas el valor y el mantenimiento de tu casa.\n\nReclámalo aquí (el enlace es solo para ti):\n${i.url}\n\nFelices fiestas,\n${i.senderName}` }
      : { subject: `Tu Registro de Hogar te está esperando`, body: `Hola${hi}:\n\nTu Registro de Hogar gratuito de parte de ${i.senderName} sigue disponible. Reclámalo aquí (el enlace es solo para ti):\n${i.url}\n\nNo enviaremos más recordatorios sobre esta invitación.\n\n${i.senderName}` };
  }
  return kind === "invitation"
    ? { subject: `A gift for your home from ${i.senderName}`, body: `Hi${hi},\n\n${i.senderName} set up a free SuCasa Home Record for you so you can keep track of your home's value and upkeep.\n\nClaim it here (this link is just for you):\n${i.url}\n\nHappy holidays,\n${i.senderName}` }
    : { subject: `Your Home Record is waiting`, body: `Hi${hi},\n\nYour free Home Record from ${i.senderName} is still available. Claim it here (this link is just for you):\n${i.url}\n\nWe won't send another reminder about this invitation.\n\n${i.senderName}` };
}
