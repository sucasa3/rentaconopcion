// Pure, browser-side preparation of a client list (agent and lender books):
// read the table, suggest a column mapping the user reviews, classify every
// file row and build small canonical batches for the existing importers.
// Nothing here saves, sends or looks anything up; the original file is only read.
import { addressKey } from "./agent-discovery";
import { normalizeEmail, normalizePhone } from "./upload-intake";

export const IMPORT_FIELDS = ["name", "first", "last", "address", "city", "state", "zip", "email", "phone", "loan", "rate", "note"] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
/** Column index per field; -1 means "not in this file". */
export type ImportMapping = Record<ImportField, number>;
/** Why a column was deliberately left for the user to decide. */
export type ColumnFlag = "mailing" | "balance" | "amount";

export const MAX_BATCH_ROWS = 500;
/** Serialized size ceiling per request, in bytes — well under the importers' 2,000,000-character limit. */
export const MAX_BATCH_BYTES = 600_000;

// English and Spanish CRM spellings, compared after normHeader (lower case, no accents, "_" separators).
const ALIASES: Record<ImportField, string[]> = {
  name: ["full_name", "fullname", "name", "client", "client_name", "owner", "owner_name", "homeowner", "homeowner_name", "contact", "contact_name", "borrower", "borrower_name", "buyer", "buyer_name", "nombre_completo", "nombre_y_apellido", "nombre_y_apellidos", "cliente", "nombre_del_cliente", "propietario", "nombre_del_propietario", "contacto", "prestatario", "comprador"],
  first: ["first_name", "firstname", "first", "given_name", "contact_first_name", "owner_first_name", "borrower_first_name", "buyer_first_name", "nombre", "primer_nombre", "nombres"],
  last: ["last_name", "lastname", "last", "surname", "family_name", "contact_last_name", "owner_last_name", "borrower_last_name", "buyer_last_name", "apellido", "apellidos"],
  address: ["property_address", "property_full_address", "property_street", "property_street_address", "site_address", "subject_property", "subject_property_address", "address", "address_1", "address1", "address_line1", "address_line_1", "street", "street_address", "addr", "full_address", "home_address", "direccion_de_la_propiedad", "direccion_propiedad", "direccion", "direccion_completa", "calle", "domicilio"],
  city: ["property_city", "city", "town", "contact_city", "ciudad", "ciudad_de_la_propiedad", "municipio"],
  state: ["property_state", "state", "st", "contact_state", "estado", "provincia"],
  zip: ["property_zip", "property_zip_code", "property_postal_code", "zip", "zipcode", "zip_code", "postal_code", "postalcode", "contact_zip", "codigo_postal", "cp", "codigo_zip"],
  email: ["email", "email_address", "e_mail", "contact_email", "primary_email", "personal_email", "correo", "correo_electronico", "email_1"],
  phone: ["phone", "mobile", "cell", "phone_number", "telephone", "contact_phone", "mobile_phone", "cell_phone", "primary_phone", "phone_1", "telefono", "celular", "movil", "telefono_celular", "telefono_movil", "numero_de_telefono"],
  loan: ["original_loan_amount", "original_loan", "original_amount", "original_balance", "original_principal", "loan_amount_at_close", "loan_amount_at_closing", "monto_original", "monto_original_del_prestamo", "prestamo_original"],
  rate: ["interest_rate", "note_rate", "rate", "apr", "tasa", "tasa_de_interes", "interes"],
  note: ["note", "notes", "comment", "comments", "nota", "notas", "comentario", "comentarios"],
};
const MAILING = /(^|_)(mail|mailing|postal_address|correspondence|billing|envio|correspondencia|facturacion)(_|$)|direccion_postal/;
const BALANCE = /current|unpaid|outstanding|remaining|principal_balance|(^|_)upb(_|$)|saldo|pendiente|actual/;
const AMOUNT = /loan|balance|amount|mortgage|principal|prestamo|monto|hipoteca|importe|saldo/;

export const normHeader = (h: string) =>
  String(h ?? "").replace(/^\uFEFF/, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Reads CSV text into a grid. Quoted commas, quotes and line breaks stay in their cell; blank lines are kept so row numbers match the file. */
export function parseCsvGrid(csv: string): string[][] {
  const grid: string[][] = [];
  let row: string[] = [], cur = "", quoted = false;
  const text = csv.replace(/^\uFEFF/, "");
  // Semicolon-separated exports (common in Spanish-locale Excel) are detected from the first line.
  const firstLine = text.slice(0, text.indexOf("\n") < 0 ? text.length : text.indexOf("\n"));
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : (firstLine.match(/\t/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? "\t" : ",";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cur.trim()); cur = ""; }
    else if (ch === "\n") { row.push(cur.trim()); cur = ""; grid.push(row); row = []; }
    else if (ch !== "\r") cur += ch;
  }
  if (cur !== "" || row.length) { row.push(cur.trim()); grid.push(row); }
  return grid;
}

/** Decodes file bytes as UTF-8, falling back to Windows-1252 so accented names from older Excel exports survive. */
export function decodeText(buf: ArrayBuffer): string {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
  catch { return new TextDecoder("windows-1252").decode(buf); }
}

/** The header is the first of the top rows with at least two recognised columns (exports often start with a title row). */
export function findHeaderRow(grid: string[][]): number {
  const known = new Set(Object.values(ALIASES).flat());
  for (let i = 0; i < Math.min(grid.length, 10); i++) {
    if ((grid[i] ?? []).map(normHeader).filter((h) => known.has(h)).length >= 2) return i;
  }
  return Math.max(0, grid.findIndex((r) => r.some((c) => c !== "")));
}

/**
 * Best guess from header names only; each column is used at most once.
 * Mailing-address columns, current-balance columns and unclear money columns
 * are never chosen automatically — they are flagged for the user instead.
 */
export function suggestClientMapping(headers: string[]): { mapping: ImportMapping; flags: Record<number, ColumnFlag> } {
  const norm = headers.map(normHeader);
  const flags: Record<number, ColumnFlag> = {};
  norm.forEach((h, i) => {
    if (!h) return;
    if (MAILING.test(h)) flags[i] = "mailing";
    else if (ALIASES.loan.includes(h)) return;
    else if (BALANCE.test(h) && AMOUNT.test(h)) flags[i] = "balance";
    else if (AMOUNT.test(h) && !/rate|tasa|number|numero|officer|type|tipo|date|fecha|id$|status|purpose|program|term/.test(h)) flags[i] = "amount";
  });
  const used = new Set<number>();
  const mapping = {} as ImportMapping;
  for (const field of IMPORT_FIELDS) {
    let found = -1;
    for (const alias of ALIASES[field]) {
      const i = norm.findIndex((h, idx) => h === alias && !used.has(idx) && !flags[idx]);
      if (i >= 0) { found = i; break; }
    }
    if (found >= 0) used.add(found);
    mapping[field] = found;
  }
  return { mapping, flags };
}

export type RowStatus =
  | "ready" | "contact_only" | "incomplete" | "duplicate_in_file" | "example"
  | "existing" | "suppressed" | "held" | "added" | "contact_saved" | "review" | "failed" | "partial" | "rejected";

/** What the server reports for one sent row, in the order the rows were sent. */
export const SERVER_OUTCOMES = ["added", "contact_saved", "existing", "duplicate_in_file", "suppressed", "held", "incomplete", "review", "failed"] as const;
export type ServerOutcome = (typeof SERVER_OUTCOMES)[number];

export interface ImportRecord {
  /** Row number in the original file (1 = first line), as a spreadsheet shows it. */
  row: number;
  name: string; address: string; city: string; state: string; zip: string;
  email: string; phone: string; loan: string; rate: string; note: string;
  status: RowStatus;
}

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);
/** ZIP codes that lost their leading zeros in a spreadsheet get them back ("2134" -> "02134"). */
export const fixZip = (z: string) => {
  const v = z.trim();
  if (/^\d{3,4}$/.test(v)) return v.padStart(5, "0");
  if (/^\d{3,4}-\d{4}$/.test(v)) return v.padStart(10, "0");
  return v;
};
const isExample = (name: string) => /^\s*(example|ejemplo|sample)\b/i.test(name);

/** "123 Main St, Roswell, GA 30075" -> parts. Only used when city, state or ZIP is missing. */
export function splitCombinedAddress(street: string): { address: string; city: string; state: string; zip: string } | null {
  const parts = street.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length < 3) return null;
  const m = (parts[parts.length - 1] ?? "").match(/^([A-Za-z]{2})\.?\s*(\d{5}(?:-\d{4})?)?$/);
  if (!m) return null;
  return { address: parts.slice(0, -2).join(", "), city: parts[parts.length - 2] ?? "", state: (m[1] ?? "").toUpperCase(), zip: m[2] ?? "" };
}

/** One record per non-blank data row, in file order, with values exactly as written (trimmed). */
export function buildRecords(grid: string[][], headerRow: number, m: ImportMapping): ImportRecord[] {
  const out: ImportRecord[] = [];
  for (let i = headerRow + 1; i < grid.length; i++) {
    const cells = grid[i] ?? [];
    if (!cells.some((c) => String(c ?? "").trim() !== "")) continue;
    const get = (f: ImportField) => (m[f] >= 0 ? String(cells[m[f]] ?? "").trim() : "");
    let address = get("address"), city = get("city"), state = get("state"), zip = get("zip");
    if (address.includes(",") && (!city || !state || !zip)) {
      const s = splitCombinedAddress(address);
      if (s) { address = s.address; city = city || s.city; state = state || s.state; zip = zip || s.zip; }
    }
    out.push({
      row: i + 1,
      name: cut(get("name") || [get("first"), get("last")].filter(Boolean).join(" "), 160),
      address: cut(address, 240), city: cut(city, 120), state: cut(state, 40), zip: cut(fixZip(zip), 20),
      email: cut(get("email"), 200), phone: cut(get("phone"), 40),
      loan: cut(get("loan"), 40), rate: cut(get("rate"), 20), note: cut(get("note"), 1000),
      status: "ready",
    });
  }
  return out;
}

/**
 * First pass, in the browser. A row needs a name and an address to become a
 * Home Profile; a named row with only a valid phone or email is contact-only; the
 * same home (or, for lenders, the same email) later in the file is a duplicate.
 */
export function classifyLocal(records: ImportRecord[], workspace: "agent" | "lender"): ImportRecord[] {
  const seen = new Set<string>();
  return records.map((r) => {
    let status: RowStatus = "ready";
    if (isExample(r.name)) status = "example";
    // Without an address, a row is kept only with a valid email or 10-digit phone.
    else if (!r.name || (!r.address && !normalizeEmail(r.email) && !normalizePhone(r.phone))) status = "incomplete";
    else {
      const email = r.email.trim().toLowerCase(), vEmail = normalizeEmail(r.email), vPhone = normalizePhone(r.phone);
      const keys = r.address
        ? [`a:${addressKey(r)}`, ...(workspace === "lender" && email ? [`e:${email}`] : [])]
        : [...(vEmail ? [`e:${vEmail}`] : []), ...(vPhone ? [`p:${vPhone}`] : [])];
      if (keys.some((k) => seen.has(k))) status = "duplicate_in_file";
      else { keys.forEach((k) => seen.add(k)); if (!r.address) status = "contact_only"; }
    }
    return { ...r, status };
  });
}

/** Applies the read-only server check (already in the book / opted out), then the remaining capacity in file order. */
export function applyPreflight(
  records: ImportRecord[], check: { existing: Iterable<number>; suppressed: Iterable<number>; capacityRemaining: number | null },
): ImportRecord[] {
  const existing = new Set(check.existing), suppressed = new Set(check.suppressed);
  let left = check.capacityRemaining == null ? Infinity : Math.max(0, check.capacityRemaining);
  return records.map((r) => {
    if (r.status !== "ready" && r.status !== "contact_only") return r;
    if (suppressed.has(r.row)) return { ...r, status: "suppressed" as const };
    if (existing.has(r.row)) return { ...r, status: "existing" as const };
    // A contact without an address never uses Home Profile capacity.
    if (r.status === "contact_only") return r;
    if (left <= 0) return { ...r, status: "held" as const };
    left -= 1;
    return r;
  });
}

export function countByStatus(records: ImportRecord[]): Record<RowStatus, number> {
  const out = { ready: 0, contact_only: 0, incomplete: 0, duplicate_in_file: 0, example: 0, existing: 0, suppressed: 0, held: 0, added: 0, contact_saved: 0, review: 0, failed: 0, partial: 0, rejected: 0 };
  for (const r of records) out[r.status] += 1;
  return out;
}

// Headers the existing importers already read. Only these columns ever leave the browser.
const CANONICAL = ["full_name", "address", "city", "state", "zip", "email", "phone", "loan_amount", "rate", "note"] as const;
const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const csvLine = (r: ImportRecord) => [r.name, r.address, r.city, r.state, r.zip, r.email, r.phone, r.loan, r.rate, r.note].map((v) => csvCell(v.replace(/\r?\n/g, " "))).join(",");
const bytes = (s: string) => new TextEncoder().encode(s).length;

export interface ImportBatch { csv: string; rows: number[] }

/** Batches of at most `maxRows` rows that also stay under `maxBytes` once serialized. */
export function toCsvBatches(records: ImportRecord[], maxRows = MAX_BATCH_ROWS, maxBytes = MAX_BATCH_BYTES): ImportBatch[] {
  const header = CANONICAL.join(",");
  const out: ImportBatch[] = [];
  let lines: string[] = [], rows: number[] = [], size = bytes(header) + 1;
  const flush = () => { if (rows.length) out.push({ csv: [header, ...lines].join("\n"), rows }); lines = []; rows = []; size = bytes(header) + 1; };
  for (const r of records) {
    const line = csvLine(r), b = bytes(line) + 1;
    if (rows.length && (rows.length >= maxRows || size + b > maxBytes)) flush();
    lines.push(line); rows.push(r.row); size += b;
  }
  flush();
  return out;
}

export function splitBatch(b: ImportBatch): [ImportBatch, ImportBatch] {
  const [header = "", ...lines] = b.csv.split("\n");
  const mid = Math.ceil(lines.length / 2);
  return [
    { csv: [header, ...lines.slice(0, mid)].join("\n"), rows: b.rows.slice(0, mid) },
    { csv: [header, ...lines.slice(mid)].join("\n"), rows: b.rows.slice(mid) },
  ];
}

export interface BatchRun<R> { done: { batch: ImportBatch; result: R }[]; pending: ImportBatch[]; error: string | null }
const TOO_BIG = /too_big|too large|payload|413|body exceeded/i;

/**
 * Sends the pending batches in order. A finished batch is never sent again:
 * on failure the run stops with the unsent batches still pending, so calling it
 * again with the returned state retries only from the failed batch. A batch
 * the server calls too large is halved and retried automatically.
 */
export async function runImportBatches<R>(
  state: BatchRun<R>, send: (batch: ImportBatch) => Promise<R>, onProgress?: (s: BatchRun<R>) => void,
): Promise<BatchRun<R>> {
  let s: BatchRun<R> = { done: [...state.done], pending: [...state.pending], error: null };
  onProgress?.(s);
  while (s.pending.length) {
    const batch = s.pending[0]!;
    try {
      const result = await send(batch);
      s = { done: [...s.done, { batch, result }], pending: s.pending.slice(1), error: null };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (TOO_BIG.test(msg) && batch.rows.length > 1) s = { ...s, pending: [...splitBatch(batch), ...s.pending.slice(1)] };
      else { s = { ...s, error: msg || "error" }; onProgress?.(s); return s; }
    }
    onProgress?.(s);
  }
  return s;
}

/**
 * Each sent row takes the exact outcome the server reported for it (same order
 * as the batch). Only a reply without row outcomes falls back to counts: all
 * added, or the whole batch "partial". Rows of batches that never finished are rejected.
 */
export function applyRun<R>(
  records: ImportRecord[], run: BatchRun<R>, addedOf: (r: R) => number, outcomesOf?: (r: R) => readonly string[] | null | undefined,
): ImportRecord[] {
  const sent = new Map<number, RowStatus>();
  for (const d of run.done) {
    const outcomes = outcomesOf?.(d.result);
    const whole: RowStatus = addedOf(d.result) >= d.batch.rows.length ? "added" : "partial";
    d.batch.rows.forEach((n, i) => {
      const o = outcomes?.[i];
      sent.set(n, outcomes ? ((SERVER_OUTCOMES as readonly string[]).includes(o ?? "") ? (o as RowStatus) : "failed") : whole);
    });
  }
  for (const b of run.pending) for (const n of b.rows) sent.set(n, "rejected");
  return records.map((r) => (sent.has(r.row) ? { ...r, status: sent.get(r.row)! } : r));
}

/** Rows that ended up saved. Everything else is an exception with a reason. */
export const isSaved = (s: RowStatus) => s === "added" || s === "contact_saved";

const REASONS: Record<Exclude<RowStatus, "ready" | "added" | "contact_saved">, [string, string]> = {
  contact_only: ["Contact without an address — not sent. Upload it again to save it as a contact.", "Contacto sin dirección — no se envió. Súbelo de nuevo para guardarlo como contacto."],
  incomplete: ["Missing a name, or no address and no valid phone or email.", "Falta el nombre, o no tiene dirección ni un teléfono o correo válido."],
  review: ["Not added — it matches a record in your book under a different name or address and needs your review.", "No se agregó — coincide con un registro de tu cartera con otro nombre o dirección y necesita tu revisión."],
  failed: ["Could not be saved. Nothing was changed — upload this row again.", "No se pudo guardar. No se cambió nada — sube esta fila otra vez."],
  duplicate_in_file: ["Same home or contact appears earlier in this file.", "La misma casa o contacto aparece antes en este archivo."],
  example: ["Template example row — never imported.", "Fila de ejemplo de la plantilla — nunca se importa."],
  existing: ["Already in your client book — not added again and not changed.", "Ya está en tu cartera — no se agregó de nuevo ni se modificó."],
  suppressed: ["This person asked not to be contacted or to be removed — not added.", "Esta persona pidió no ser contactada o ser eliminada — no se agregó."],
  held: ["Not added — your account capacity was reached. Upload again after adding capacity.", "No se agregó — se alcanzó la capacidad de tu cuenta. Súbelo de nuevo después de ampliar la capacidad."],
  partial: ["Sent, but not every record in this batch was added (some were already in your book, held or need review). See your upload results.", "Enviado, pero no todos los registros de este lote se agregaron (algunos ya estaban en tu cartera, quedaron en espera o necesitan revisión). Mira los resultados de tu carga."],
  rejected: ["Not saved — this batch did not finish. Use Retry to send it again.", "No se guardó — este lote no terminó. Usa Reintentar para enviarlo otra vez."],
};
export const statusReason = (s: RowStatus, es: boolean) => (s === "ready" || isSaved(s) ? "" : REASONS[s][es ? 1 : 0]);

// A cell that a spreadsheet would run as a formula is written as plain text.
const safe = (v: string) => csvCell(/^[=+\-@]/.test(v) ? `'${v}` : v);

/**
 * Only rows that were not saved, with the original row number and a plain reason.
 * Before saving, `willSend` leaves out the rows that are about to be imported.
 */
export function exceptionsCsv(records: ImportRecord[], es: boolean, willSend?: (r: ImportRecord) => boolean): string {
  const head = es ? ["fila_original", "motivo", "nombre", "direccion", "ciudad", "estado", "codigo_postal", "correo", "telefono"] : ["original_row", "reason", "name", "address", "city", "state", "zip", "email", "phone"];
  const lines = records.filter((r) => !isSaved(r.status) && r.status !== "ready" && !willSend?.(r)).map((r) =>
    [String(r.row), statusReason(r.status, es), r.name, r.address, r.city, r.state, r.zip, r.email, r.phone].map(safe).join(","));
  return "\uFEFF" + [head.join(","), ...lines].join("\r\n");
}

// ------------------------------------------------------------------ templates
export const TEMPLATE_HEADERS = ["full_name", "property_address", "city", "state", "zip", "email", "phone", "original_loan_amount", "interest_rate", "note"];
/** The example row starts with EXAMPLE/EJEMPLO, which the importer always skips. */
export const TEMPLATE_EXAMPLE = ["EXAMPLE - delete this row / EJEMPLO - borra esta fila", "123 Sample St", "Roswell", "GA", "30075", "name@example.com", "555-010-0100", "250000", "6.5", ""];
export const TEMPLATE_INSTRUCTIONS: [string, string][] = [
  ["English", "Español"],
  ["One homeowner per row. Keep the header row.", "Un propietario por fila. Conserva la fila de encabezados."],
  ["full_name is required. You may use first_name and last_name columns instead.", "full_name es obligatorio. Puedes usar columnas first_name y last_name en su lugar."],
  ["property_address is the home itself, not a mailing address. A full address in one cell also works.", "property_address es la casa, no una dirección postal. También sirve la dirección completa en una sola celda."],
  ["Format the zip and phone columns as Text so leading zeros are kept.", "Da formato de Texto a las columnas zip y phone para conservar los ceros iniciales."],
  ["original_loan_amount is the amount at closing, never today's balance. Leave it blank if unknown.", "original_loan_amount es el monto al cierre, nunca el saldo de hoy. Déjalo en blanco si no lo sabes."],
  ["Rows that start with EXAMPLE or EJEMPLO are ignored. Delete the example row before uploading.", "Las filas que empiezan con EXAMPLE o EJEMPLO se ignoran. Borra la fila de ejemplo antes de subir."],
  ["Extra columns from your CRM are fine — SuCasa ignores them after you review the mapping.", "Las columnas adicionales de tu CRM no son problema — SuCasa las ignora después de que revises las columnas."],
];
