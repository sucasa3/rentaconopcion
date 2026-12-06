import { describe, expect, it } from "vitest";
import {
  mapUploadRows, parseCsvTable, rowLanguage, runUploadBatches, suggestMapping, toBatches, uploadCounts, type UploadRowResult,
} from "../invitation-upload";

// Fictional people only. Reordered columns, no language column, a quoted comma and a repeated row.
export const SAMPLE_CSV = [
  "ZIP,Property Address,Email,State,Last Name,First Name,City",
  '30301,"12 Peach Lane, Unit 4",ana@example.invalid,GA,Reyes,Ana,Atlanta',
  "30302,48 Oak Street,ben@example.invalid,GA,Stone,Ben,Atlanta",
  '30301,"12 Peach Lane, Unit 4",ana@example.invalid,GA,Reyes,Ana,Atlanta',
  "",
  "30303,7 Elm Court,,GA,Park,Cy,Decatur",
].join("\r\n");

describe("homeowner list upload (pure)", () => {
  it("suggests mappings for reordered columns and leaves language unmapped", () => {
    const { headers } = parseCsvTable(SAMPLE_CSV);
    expect(suggestMapping(headers)).toEqual({ name: -1, first: 5, last: 4, email: 2, address: 1, city: 6, state: 3, zip: 0, language: -1 });
  });

  it("keeps a quoted comma inside its cell, joins first and last name, and skips blank lines", () => {
    const { headers, rows } = parseCsvTable(SAMPLE_CSV);
    const mapped = mapUploadRows(rows, suggestMapping(headers));
    expect(mapped).toHaveLength(4);
    expect(mapped[0]).toEqual({ name: "Ana Reyes", email: "ana@example.invalid", address: "12 Peach Lane, Unit 4", city: "Atlanta", state: "GA", zip: "30301", language: "" });
    expect(mapped[2]).toEqual(mapped[0]);
    expect(mapped[3]?.email).toBe("");
  });

  it("a full-name column wins over first and last, and a corrected mapping is honoured", () => {
    const { headers, rows } = parseCsvTable("Buyer,Mail,Street\nDana Fox,dana@example.invalid,9 Pine Rd");
    const m = suggestMapping(headers);
    expect(m.name).toBe(0);
    expect(m.email).toBe(-1);
    expect(mapUploadRows(rows, { ...m, email: 1, address: 2 })[0]).toMatchObject({ name: "Dana Fox", email: "dana@example.invalid", address: "9 Pine Rd" });
  });

  it("blank language uses the campaign's language; written values keep the existing rule", () => {
    expect(rowLanguage("", "es")).toBe("es");
    expect(rowLanguage(null, "en")).toBe("en");
    expect(rowLanguage(undefined, "recipient")).toBe("en");
    expect(rowLanguage(" ES ", "en")).toBe("es");
    expect(rowLanguage("en", "es")).toBe("en");
    expect(rowLanguage("klingon", "es")).toBe("en");
  });

  it("stops at a failed batch, keeps finished batches and retries only from the failure", async () => {
    const ok = (n: number): UploadRowResult[] => Array.from({ length: n }, () => ({ status: "eligible", reason: null, already: false }));
    const batches = toBatches([1, 2, 3, 4, 5], 2);
    const calls: number[] = [];
    let failOnce = true;
    const send = async (b: number[], i: number) => {
      calls.push(i);
      if (i === 1 && failOnce) { failOnce = false; throw new Error("Connection lost."); }
      return ok(b.length);
    };
    const first = await runUploadBatches(batches, send);
    expect(first).toMatchObject({ error: "Connection lost." });
    expect(first.done).toHaveLength(1);
    const second = await runUploadBatches(batches, send, first);
    expect(second.error).toBeNull();
    expect(second.done.flat()).toHaveLength(5);
    expect(calls).toEqual([0, 1, 1, 2]);
  });

  it("rows already on the list count as duplicates, never as new reservations", () => {
    expect(uploadCounts([
      { status: "eligible", reason: null, already: false }, { status: "eligible", reason: null, already: true },
      { status: "invalid", reason: "missing_email", already: false },
    ])).toEqual({ eligible: 1, duplicate: 1, invalid: 1 });
  });
});
