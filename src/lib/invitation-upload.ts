// Pure helpers for "Upload homeowner list" in Invitation campaigns: read a
// CSV table, suggest column mappings, build intake rows and run bounded,
// retry-safe batches. Nothing here saves, sends or looks anything up.
import type { IntakeRow } from "./invitation-campaign";

export const UPLOAD_BATCH_SIZE = 50;
export const UPLOAD_MAX_ROWS = 20000;

export const UPLOAD_FIELDS = ["name", "first", "last", "email", "address", "city", "state", "zip", "language"] as const;
export type UploadField = (typeof UPLOAD_FIELDS)[number];
/** Column index per field; -1 means "not in this file". */
export type UploadMapping = Record<UploadField, number>;

// Same header spellings the client-list importers accept (upload-intake.ts), plus language.
const ALIASES: Record<UploadField, string[]> = {
  name: ["full_name", "fullname", "name", "client", "client_name", "owner", "owner_name", "homeowner", "homeowner_name", "contact", "contact_name", "borrower", "borrower_name", "buyer", "buyer_name"],
  first: ["first_name", "firstname", "first", "contact_first_name", "owner_first_name", "borrower_first_name"],
  last: ["last_name", "lastname", "last", "surname", "contact_last_name", "owner_last_name", "borrower_last_name"],
  email: ["email", "email_address", "e_mail", "contact_email", "primary_email"],
  address: ["address", "address_1", "address1", "street", "address_line1", "street_address", "property_address", "site_address", "addr", "full_address", "property_full_address"],
  city: ["city", "property_city", "town", "contact_city"],
  state: ["state", "st", "property_state", "contact_state"],
  zip: ["zip", "zipcode", "postal_code", "zip_code", "postalcode", "property_zip", "contact_zip"],
  language: ["language", "lang", "preferred_language", "idioma"],
};
const normHeader = (h: string) => h.replace(/^\uFEFF/, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Reads CSV text into a header row and data rows. Quoted commas, quotes and line breaks stay inside their cell; blank lines are skipped. */
export function parseCsvTable(csv: string): { headers: string[]; rows: string[][] } {
  const table: string[][] = [];
  let row: string[] = [], cur = "", quoted = false;
  const endRow = () => {
    row.push(cur.trim()); cur = "";
    if (row.some((c) => c !== "")) table.push(row);
    row = [];
  };
  const text = csv.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cur.trim()); cur = ""; }
    else if (ch === "\n") endRow();
    else if (ch !== "\r") cur += ch;
  }
  if (cur !== "" || row.length) endRow();
  const [headers = [], ...rows] = table;
  return { headers, rows };
}

/** Best guess from the header names only. Each column is suggested for at most one field. */
export function suggestMapping(headers: string[]): UploadMapping {
  const norm = headers.map(normHeader);
  const used = new Set<number>();
  const out = {} as UploadMapping;
  for (const field of UPLOAD_FIELDS) {
    let found = -1;
    for (const alias of ALIASES[field]) {
      const i = norm.findIndex((h, idx) => h === alias && !used.has(idx));
      if (i >= 0) { found = i; break; }
    }
    if (found >= 0) used.add(found);
    out[field] = found;
  }
  return out;
}

/** One intake row per file row. A full-name column wins; otherwise first + last. Language is passed through as written. */
export function mapUploadRows(rows: string[][], m: UploadMapping): IntakeRow[] {
  return rows.map((cells) => {
    const get = (f: UploadField) => (m[f] >= 0 ? (cells[m[f]] ?? "").trim() : "");
    return {
      name: get("name") || [get("first"), get("last")].filter(Boolean).join(" "),
      email: get("email"), address: get("address"), city: get("city"), state: get("state"), zip: get("zip"),
      language: get("language"),
    };
  });
}

/**
 * Language for one row. A blank value uses the campaign's language; a written
 * value keeps the existing rule ("es" is Spanish, anything else English).
 * Never guessed from a name.
 */
export function rowLanguage(raw: string | null | undefined, campaignLanguage: "en" | "es" | "recipient"): "en" | "es" {
  const v = (raw ?? "").trim().toLowerCase();
  if (!v) return campaignLanguage === "es" ? "es" : "en";
  return v === "es" ? "es" : "en";
}

export function toBatches<T>(rows: T[], size = UPLOAD_BATCH_SIZE): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

export type UploadRowResult = { status: string; reason: string | null; already: boolean };
export type UploadProgress = { done: UploadRowResult[][]; error: string | null };

/**
 * Sends batches in order, starting after the ones already finished. Stops at
 * the first failure and keeps every finished batch, so calling it again with
 * the returned progress retries only from the failed batch.
 */
export async function runUploadBatches<T>(
  batches: T[][], send: (batch: T[], index: number) => Promise<UploadRowResult[]>,
  progress: UploadProgress = { done: [], error: null }, onProgress?: (p: UploadProgress) => void,
): Promise<UploadProgress> {
  let p: UploadProgress = { done: [...progress.done], error: null };
  onProgress?.(p);
  for (let i = p.done.length; i < batches.length; i++) {
    try {
      const result = await send(batches[i] ?? [], i);
      p = { done: [...p.done, result], error: null };
    } catch (e) {
      p = { done: p.done, error: e instanceof Error && e.message ? e.message : "This batch could not be saved." };
      onProgress?.(p);
      return p;
    }
    onProgress?.(p);
  }
  return p;
}

/** Counts for this upload. A row already on the campaign's list counts as a duplicate, never as a new reservation. */
export function uploadCounts(results: UploadRowResult[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of results) {
    const k = r.already ? "duplicate" : r.status;
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}
