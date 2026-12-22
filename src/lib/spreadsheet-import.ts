/**
 * Client-side conversion of an uploaded homeowner list into CSV text.
 *
 * Behavior is intentionally identical to the previous inline implementation in
 * BulkClientUpload: .xlsx/.xls workbooks are parsed in the browser with SheetJS
 * (vendored Community Edition 0.20.3), the first worksheet is converted to CSV,
 * and any other file is read as plain text. No formulas are evaluated and no
 * HTML is produced.
 */

export function isSpreadsheetName(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith(".xlsx") || lower.endsWith(".xls");
}

type FileLike = {
  name: string;
  text: () => Promise<string>;
  arrayBuffer: () => Promise<ArrayBuffer>;
};

export async function workbookBufferToCsv(buf: ArrayBuffer): Promise<string> {
  const XLSX = await import("@/vendor/xlsx/xlsx.mjs");
  const wb = XLSX.read(buf, { type: "array" });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error("That workbook has no sheets");
  const sheet = wb.Sheets[sheetName];
  if (!sheet) throw new Error("That workbook has no sheets");
  return XLSX.utils.sheet_to_csv(sheet);
}

export async function fileToCsv(file: FileLike): Promise<string> {
  const csv = isSpreadsheetName(file.name)
    ? await workbookBufferToCsv(await file.arrayBuffer())
    : await file.text();
  if (!csv.trim()) throw new Error("That file looks empty");
  return csv;
}

/** Reads the first worksheet (or a CSV file) into a grid of text cells, exactly as displayed. Blank rows are kept so row numbers match the file. */
export async function fileToGrid(file: FileLike): Promise<string[][]> {
  const { parseCsvGrid, decodeText } = await import("./client-import");
  const buf = await file.arrayBuffer();
  let grid: string[][];
  if (isSpreadsheetName(file.name)) {
    const XLSX = (await import("@/vendor/xlsx/xlsx.mjs")) as any;
    const wb = XLSX.read(buf, { type: "array" });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    if (!sheet) throw new Error("That workbook has no sheets");
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: "", blankrows: true }) as unknown[][];
    grid = rows.map((r) => r.map((c) => String(c ?? "").trim()));
  } else grid = parseCsvGrid(decodeText(buf));
  if (!grid.some((r) => r.some((c) => c !== ""))) throw new Error("That file looks empty");
  return grid;
}

/** Excel template: a Contacts sheet with one clearly marked example row, and bilingual instructions on a second sheet. */
export async function templateWorkbook(): Promise<ArrayBuffer> {
  const { TEMPLATE_HEADERS, TEMPLATE_EXAMPLE, TEMPLATE_INSTRUCTIONS } = await import("./client-import");
  const XLSX = (await import("@/vendor/xlsx/xlsx.mjs")) as any;
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS, TEMPLATE_EXAMPLE]);
  // Text cells keep leading zeros in ZIP codes and phone numbers.
  for (const k of Object.keys(ws)) if (!k.startsWith("!")) { ws[k].t = "s"; ws[k].z = "@"; ws[k].v = String(ws[k].v ?? ""); }
  ws["!cols"] = TEMPLATE_HEADERS.map(() => ({ wch: 24 }));
  XLSX.utils.book_append_sheet(wb, ws, "Contacts");
  const info = XLSX.utils.aoa_to_sheet(TEMPLATE_INSTRUCTIONS);
  info["!cols"] = [{ wch: 90 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, info, "Instructions - Instrucciones");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}
