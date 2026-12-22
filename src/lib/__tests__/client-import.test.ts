import { describe, expect, it } from "vitest";
import {
  applyPreflight, applyRun, buildRecords, classifyLocal, countByStatus, decodeText, exceptionsCsv, findHeaderRow,
  parseCsvGrid, runImportBatches, suggestClientMapping, toCsvBatches, MAX_BATCH_BYTES, MAX_BATCH_ROWS,
  TEMPLATE_EXAMPLE, TEMPLATE_HEADERS, type BatchRun, type ImportBatch,
} from "../client-import";
import { parseClientCsv } from "../lender.server";
import { parseUploadCsv } from "../upload-intake";

// Synthetic data only — fictional names and addresses.
const CRM = ["Contact First Name", "Contact Last Name", "Property Address", "Property City", "Property State", "Property Zip", "Contact Email", "Contact Phone"];
function crmCsv(n: number, extraCols: number, opts: { dupEvery?: number; noAddressEvery?: number; blankEvery?: number } = {}) {
  const extra = Array.from({ length: extraCols }, (_, i) => `CRM Field ${i + 1}`);
  const lines = [[...CRM, ...extra].join(",")];
  for (let i = 1; i <= n; i++) {
    const k = opts.dupEvery && i % opts.dupEvery === 0 && i > 600 ? i - 600 : i; // repeats a row from an earlier batch
    const noAddr = opts.noAddressEvery && i % opts.noAddressEvery === 0;
    const blank = opts.blankEvery && i % opts.blankEvery === 0;
    lines.push([
      blank ? "" : `Test${k}`, blank ? "" : `Person${k}`, noAddr || blank ? "" : `"${k} Fictional Ave, Apt ${k % 9}"`, "Roswell", "GA", "30075",
      blank ? "" : `test${k}@example.invalid`, `555010${String(k % 10000).padStart(4, "0")}`,
      ...extra.map((_, j) => `value ${i}-${j} lorem ipsum dolor`),
    ].join(","));
  }
  return lines.join("\n");
}
const prepare = (csv: string, workspace: "agent" | "lender" = "agent") => {
  const grid = parseCsvGrid(csv);
  const h = findHeaderRow(grid);
  const { mapping, flags } = suggestClientMapping(grid[h] ?? []);
  return { grid, mapping, flags, records: classifyLocal(buildRecords(grid, h, mapping), workspace) };
};
/** Stand-in for the importer: adds new homes, reports repeats as existing. */
const fakeServer = () => {
  const book = new Set<string>();
  let calls = 0;
  return {
    book, calls: () => calls,
    send: async (b: ImportBatch) => {
      calls++;
      let added = 0, existing = 0;
      for (const r of parseClientCsv(b.csv)) { const k = `${r.address}|${r.zip}`; if (book.has(k)) existing++; else { book.add(k); added++; } }
      return { added, existing };
    },
  };
};
const fresh = (batches: ImportBatch[]): BatchRun<{ added: number; existing: number }> => ({ done: [], pending: batches, error: null });

describe("column mapping", () => {
  it("recognises English CRM headers and split names", () => {
    const { mapping } = suggestClientMapping(CRM);
    expect([mapping.first, mapping.last, mapping.address, mapping.city, mapping.state, mapping.zip, mapping.email, mapping.phone]).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
  it("recognises Spanish headers with accents", () => {
    const { mapping } = suggestClientMapping(["Nombre", "Apellidos", "Dirección de la propiedad", "Ciudad", "Estado", "Código Postal", "Correo electrónico", "Teléfono"]);
    expect([mapping.first, mapping.last, mapping.address, mapping.city, mapping.state, mapping.zip, mapping.email, mapping.phone]).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
  it("prefers the property address and never picks a mailing address by itself", () => {
    const both = suggestClientMapping(["Name", "Mailing Address", "Property Address"]);
    expect(both.mapping.address).toBe(2);
    expect(both.flags[1]).toBe("mailing");
    const only = suggestClientMapping(["Name", "Mailing Address", "Dirección postal"]);
    expect(only.mapping.address).toBe(-1);
    expect(only.flags).toEqual({ 1: "mailing", 2: "mailing" });
  });
  it("maps an original loan amount but never guesses a balance or an unclear amount", () => {
    const m = suggestClientMapping(["Name", "Address", "Original Loan Amount", "Current Balance", "Loan Amount", "Saldo actual", "Interest Rate", "Loan Number"]);
    expect(m.mapping.loan).toBe(2);
    expect(m.mapping.rate).toBe(6);
    expect(m.flags).toEqual({ 3: "balance", 4: "amount", 5: "balance" });
    expect(suggestClientMapping(["Name", "Address", "Balance"]).mapping.loan).toBe(-1);
  });
});

describe("reading the file", () => {
  it("keeps accents, leading zeros, quoted commas and original row numbers", () => {
    const csv = "Report title\n\nNombre completo,Dirección,Ciudad,Estado,Código postal,Teléfono\n\"Peña, José\",\"1 Calle Ñu, Apt 2\",Boston,MA,02134,0044123456\n\nMaría Núñez,\"9 Elm St, Hartford, CT 06101\",,,,\nAna Díaz,3 Oak St,Newark,NJ,7102,\n";
    const { records } = prepare(csv);
    expect(records.map((r) => r.row)).toEqual([4, 6, 7]);
    expect(records[0]).toMatchObject({ name: "Peña, José", address: "1 Calle Ñu, Apt 2", zip: "02134", phone: "0044123456" });
    expect(records[1]).toMatchObject({ name: "María Núñez", address: "9 Elm St", city: "Hartford", state: "CT", zip: "06101" });
    expect(records[2]?.zip).toBe("07102"); // zeros lost in a spreadsheet are restored
  });
  it("reads Windows-1252 text and semicolon-separated files", () => {
    const bytes = new Uint8Array([78, 111, 109, 98, 114, 101, 59, 68, 105, 114, 101, 99, 99, 105, 243, 110, 10, 74, 111, 115, 233, 59, 49, 32, 65, 32, 83, 116]);
    const grid = parseCsvGrid(decodeText(bytes.buffer));
    expect(grid).toEqual([["Nombre", "Dirección"], ["José", "1 A St"]]);
  });
  it("never imports the template example row", () => {
    const { records } = prepare([TEMPLATE_HEADERS.join(","), TEMPLATE_EXAMPLE.join(","), "Real Person,5 Oak St,Roswell,GA,30075,,,,,"].join("\n"));
    expect(records.map((r) => r.status)).toEqual(["example", "ready"]);
    expect(toCsvBatches(records.filter((r) => r.status === "ready"))[0]?.rows).toEqual([3]);
  });
});

describe("classification and batches", () => {
  it("flags incomplete, contact-only and duplicate rows; lenders also match on email", () => {
    const csv = "name,address,zip,email,phone\nA One,1 Main St,30075,a@x.invalid,\nA Dup,1 Main Street,30075,,\nB Two,,,b@x.invalid,\n,9 Elm St,30075,,\nC Three,,,,\nD Four,2 Oak St,30075,a@x.invalid,";
    expect(prepare(csv, "agent").records.map((r) => r.status)).toEqual(["ready", "duplicate_in_file", "contact_only", "incomplete", "incomplete", "ready"]);
    expect(prepare(csv, "lender").records.map((r) => r.status)).toEqual(["ready", "duplicate_in_file", "contact_only", "incomplete", "incomplete", "duplicate_in_file"]);
  });
  it("applies the server check and capacity in file order", () => {
    const { records } = prepare("name,address,zip\nA,1 A St,30075\nB,2 B St,30075\nC,3 C St,30075\nD,4 D St,30075\nE,5 E St,30075");
    const out = applyPreflight(records, { existing: [3], suppressed: [4], capacityRemaining: 2 });
    expect(out.map((r) => r.status)).toEqual(["ready", "existing", "suppressed", "ready", "held"]);
    expect(applyPreflight(records, { existing: [], suppressed: [], capacityRemaining: null }).every((r) => r.status === "ready")).toBe(true);
  });
  it("sends only canonical columns that both importers read", () => {
    const { records } = prepare(crmCsv(3, 70));
    const csv = toCsvBatches(records)[0]!.csv;
    expect(csv.split("\n")[0]).toBe("full_name,address,city,state,zip,email,phone,loan_amount,rate,note");
    expect(parseClientCsv(csv)[0]).toMatchObject({ full_name: "Test1 Person1", address: "1 Fictional Ave, Apt 1", zip: "30075" });
    expect(parseUploadCsv(csv).rows[0]).toMatchObject({ name: "Test1 Person1", phone: "5550100001" });
  });
  it("splits batches by row count and by serialized size", () => {
    const { records } = prepare(crmCsv(1200, 0));
    expect(toCsvBatches(records).map((b) => b.rows.length)).toEqual([500, 500, 200]);
    const small = toCsvBatches(records, 500, 5_000);
    expect(small.length).toBeGreaterThan(10);
    expect(small.every((b) => new TextEncoder().encode(b.csv).length <= 5_000)).toBe(true);
    expect(small.flatMap((b) => b.rows)).toEqual(records.map((r) => r.row));
  });
});

describe("batched import run", () => {
  it("retries only from the failed batch and stays duplicate-safe", async () => {
    const { records } = prepare(crmCsv(1700, 0));
    const server = fakeServer();
    let fail = true;
    const send = async (b: ImportBatch) => {
      if (b.rows[0] === 1002 && fail) { fail = false; await server.send(b); throw new Error("Failed to fetch"); } // saved, but the reply was lost
      return server.send(b);
    };
    const first = await runImportBatches(fresh(toCsvBatches(records)), send);
    expect(first.error).toBe("Failed to fetch");
    expect(first.done.length).toBe(2);
    expect(first.pending.map((b) => b.rows.length)).toEqual([500, 200]);
    const callsBefore = server.calls();
    const second = await runImportBatches(first, send);
    expect(second.error).toBeNull();
    expect(server.calls() - callsBefore).toBe(2); // finished batches were not sent again
    expect(server.book.size).toBe(1700); // the replayed batch added nothing twice
    expect(second.done[2]?.result).toEqual({ added: 0, existing: 500 });
    const after = countByStatus(applyRun(records, second, (r) => r.added));
    expect(after).toMatchObject({ added: 1200, partial: 500, rejected: 0 });
  });
  it("halves a batch the server calls too large", async () => {
    const { records } = prepare(crmCsv(900, 0));
    const server = fakeServer();
    const sizes: number[] = [];
    const run = await runImportBatches(fresh(toCsvBatches(records)), async (b) => {
      if (b.rows.length > 200) throw new Error('[{"code":"too_big","maximum":2000000}]');
      sizes.push(b.rows.length);
      return server.send(b);
    });
    expect(run.error).toBeNull();
    expect(Math.max(...sizes)).toBeLessThanOrEqual(200);
    expect(server.book.size).toBe(900);
  });
  it("lists every row that was not added, with its original row number and a reason", () => {
    const { records } = prepare("name,address,zip\nA,1 A St,30075\n=cmd,,\nA again,1 A St,30075");
    const lines = exceptionsCsv(records, false).split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('3,"Missing a name');
    expect(lines[1]).toContain("'=cmd");
    expect(lines[2]?.startsWith("4,Same home or contact")).toBe(true);
    expect(exceptionsCsv(records, true)).toContain("fila_original");
  });
});

describe("synthetic scale (browser-side preparation and batching)", () => {
  const scale = (n: number, cols: number) => {
    const csv = crmCsv(n, cols, { dupEvery: 400, noAddressEvery: 97, blankEvery: 251 });
    const t0 = performance.now();
    const { records } = prepare(csv);
    const batches = toCsvBatches(records.filter((r) => r.status === "ready"));
    const ms = Math.round(performance.now() - t0);
    const c = countByStatus(records);
    const largest = Math.max(...batches.map((b) => new TextEncoder().encode(b.csv).length));
    console.log(`[scale] ${n} rows x ${cols + 8} cols: source ${(csv.length / 1e6).toFixed(2)} MB, prepared in ${ms} ms, ${batches.length} batches, largest ${(largest / 1000).toFixed(0)} KB`, JSON.stringify(c));
    return { csv, records, batches, c, largest };
  };
  it("1,200 contacts with 70 CRM columns", async () => {
    const { csv, records, batches, c, largest } = scale(1200, 62);
    expect(csv.length).toBeGreaterThan(2_000_000); // the file that used to be refused
    expect(records).toHaveLength(1200);
    expect(c.ready + c.contact_only + c.incomplete + c.duplicate_in_file).toBe(1200);
    expect(largest).toBeLessThan(MAX_BATCH_BYTES);
    expect(batches.every((b) => b.rows.length <= MAX_BATCH_ROWS)).toBe(true);
    const server = fakeServer();
    const run = await runImportBatches(fresh(batches), server.send);
    expect(run.done.reduce((s, d) => s + d.result.added, 0)).toBe(c.ready);
  });
  it.each([10_000, 25_000])("%i contacts, with duplicates in separate batches", async (n) => {
    const { records, batches, c, largest } = scale(n, 22);
    expect(records).toHaveLength(n);
    expect(c.duplicate_in_file).toBeGreaterThan(0);
    expect(largest).toBeLessThan(MAX_BATCH_BYTES);
    const server = fakeServer();
    const run = await runImportBatches(fresh(batches), server.send);
    expect(run.error).toBeNull();
    expect(run.done.reduce((s, d) => s + d.result.added, 0)).toBe(c.ready);
    expect(run.done.reduce((s, d) => s + d.result.existing, 0)).toBe(0); // repeats were removed before sending
    // Uploading the same file again adds nothing.
    const again = await runImportBatches(fresh(batches), server.send);
    expect(again.done.reduce((s, d) => s + d.result.added, 0)).toBe(0);
  });
});
