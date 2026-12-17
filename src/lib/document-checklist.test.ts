import { describe, expect, it } from "vitest";
import { documentChecklist } from "./document-checklist";

describe("documentChecklist", () => {
  it("gives one credit per category regardless of file count", () => {
    const r = documentChecklist([{ kind: "inspection" }, { kind: "inspection" }, { kind: "insurance" }]);
    expect([r.completed, r.total]).toEqual([2, 5]);
    expect(r.share).toBeCloseTo(0.4);
  });

  it("does not credit a category from an unrelated document type", () => {
    const r = documentChecklist([{ kind: "other" }, { kind: "deed" }, { kind: "warranty" }]);
    expect(r.completed).toBe(0);
  });

  it("leaves out the mortgage statement when records show no mortgage", () => {
    const r = documentChecklist([{ kind: "property_tax" }], { mortgageApplies: false });
    expect(r.items.map((i) => i.category)).toEqual(["inspection", "insurance", "tax", "records"]);
    expect([r.completed, r.total]).toEqual([1, 4]);
  });

  it("reaches 100% only when every applicable category has a document", () => {
    const all = ["inspection", "insurance", "mortgage_statement", "property_tax", "service_record"].map((kind) => ({ kind }));
    expect(documentChecklist(all).share).toBe(1);
    expect(documentChecklist(all.slice(0, 4)).share).toBeLessThan(1);
  });
});
