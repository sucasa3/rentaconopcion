import { describe, expect, it } from "vitest";
import { candidateFor, partitionSuppressed, partitionSuppressedBatch } from "../suppression.server";

// Synthetic register: one fully suppressed email, one email-only (provider) entry, one suppressed phone.
const reg = [
  { ...pick(candidateFor({ email: "gone@x.invalid" })), scope: "all" },
  { ...pick(candidateFor({ email: "bounce@x.invalid" })), scope: "email" },
  { ...pick(candidateFor({ phone: "555-010-0001" })), scope: null },
];
function pick(c: any) { return { email_hmac: c.emailHmac, phone_hmac: c.phoneHmac, address_hmac: null }; }
function admin(counter: { n: number }, fail = false) {
  return { from: () => {
    let rows = reg;
    const q: any = {
      select: () => q,
      or: (expr: string) => { rows = reg.filter((r) => expr.split(",").some((p) => { const [col, , v] = p.split("."); return (r as any)[col!] === v; })); return q; },
      in: (col: string, vals: string[]) => { rows = reg.filter((r) => vals.includes((r as any)[col])); return q; },
      limit: () => { counter.n++; return Promise.resolve(fail ? { data: null, error: { message: "x" } } : { data: rows, error: null }); },
    };
    return q;
  } };
}
const rows = Array.from({ length: 450 }, (_, i) => ({ email: `p${i}@x.invalid`, phone: "" }));
rows[3] = { email: "GONE@x.invalid ", phone: "" };
rows[200] = { email: "bounce@x.invalid", phone: "" };
rows[449] = { email: "", phone: "(555) 010-0001" };
const read = (r: { email: string; phone: string }) => ({ email: r.email, phone: r.phone });

describe("partitionSuppressedBatch", () => {
  it("makes the same decision as the per-row check with far fewer lookups", async () => {
    const a = { n: 0 }, b = { n: 0 };
    const slow = await partitionSuppressed(admin(a), rows, read);
    const fast = await partitionSuppressedBatch(admin(b), rows, read);
    expect(fast.suppressed).toEqual(slow.suppressed);
    expect(fast.suppressed).toEqual([rows[3], rows[449]]); // the email-only entry does not block an import
    expect(fast.allowed).toHaveLength(448);
    expect(a.n).toBe(450);
    expect(b.n).toBeLessThanOrEqual(6);
  });
  it("throws rather than letting rows through when a lookup fails", async () => {
    await expect(partitionSuppressedBatch(admin({ n: 0 }, true), rows, read)).rejects.toThrow("Suppression lookup failed");
  });
});
