import { describe, expect, it } from "vitest";
import { personalBook, assertPersonalBook } from "./personal-book";

describe("uploader ownership", () => {
  const own = { id: "manager-book", assigned_user_id: "manager" };
  const other = { id: "officer-book", assigned_user_id: "officer" };
  it("keeps the manager's uploads in their own book regardless of team order", () => {
    expect(personalBook([other, own], "manager")).toEqual(own);
    expect(personalBook([own, other], "manager")).toEqual(own);
  });
  it("never falls back to another member or unassigned book", () => {
    expect(personalBook([other, { id: "pool", assigned_user_id: null }], "manager")).toBeNull();
  });
  const db = (book: unknown, member: unknown) => ({ from: (table: string) => {
    const q: any = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: table === "lender_portfolios" ? book : member }) };
    return q;
  } });
  it("rejects another officer's book even for a manager", async () => {
    await expect(assertPersonalBook(db(other, { user_id: "manager" }), "manager", other.id)).rejects.toThrow("own book");
  });
  it("rejects paused or removed members", async () => {
    await expect(assertPersonalBook(db(own, null), "manager", own.id)).rejects.toThrow("membership");
  });
  it("accepts only an active uploader's own book", async () => {
    expect(await assertPersonalBook(db(own, { user_id: "manager" }), "manager", own.id)).toEqual(own);
  });
});
describe("personal book resolved from the session", () => {
  type T = Record<string, Record<string, unknown>[]>;
  const fake = (t: T) => ({ tables: t, from: (name: string) => {
    const rows = (t[name] ??= []); const f: ((r: Record<string, unknown>) => boolean)[] = [];
    const q: any = {
      select: () => q, order: () => q,
      eq: (c: string, v: unknown) => { f.push((r) => r[c] === v); return q; },
      in: (c: string, v: unknown[]) => { f.push((r) => v.includes(r[c])); return q; },
      insert: async (v: Record<string, unknown>) => {
        // Mirrors the one-book-per-account unique index.
        if (rows.some((r) => r["assigned_user_id"] === v["assigned_user_id"])) return { error: { message: "duplicate" } };
        rows.push({ id: `book-${rows.length + 1}`, ...v }); return { error: null };
      },
      maybeSingle: async () => ({ data: rows.filter((r) => f.every((x) => x(r)))[0] ?? null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows.filter((r) => f.every((x) => x(r))) }).then(ok),
    };
    return q;
  } });
  const base = (): T => ({
    lender_members: [{ user_id: "owner", lender_org_id: "agency" }],
    lender_orgs: [{ id: "agency", org_type: "agent" }, { id: "bank", org_type: "lender" }],
    lender_portfolios: [{ id: "shared", lender_org_id: "agency", assigned_user_id: "officer" }],
    profiles: [{ id: "owner", full_name: "Olive Owner" }],
  });
  it("creates one book for an owner who has none, leaving other books alone, and never a second", async () => {
    const { resolvePersonalBook } = await import("./personal-book");
    const db = fake(base());
    const a = await resolvePersonalBook(db, "owner", "agent");
    const b = await resolvePersonalBook(db, "owner", "agent");
    expect(a).toMatchObject({ lender_org_id: "agency", assigned_user_id: "owner" });
    expect(b.id).toBe(a.id);
    expect(db.tables["lender_portfolios"]).toHaveLength(2);
    expect(db.tables["lender_portfolios"]![0]).toMatchObject({ id: "shared", assigned_user_id: "officer" });
  });
  it("returns the caller's existing book and never another member's", async () => {
    const { resolvePersonalBook } = await import("./personal-book");
    const t = base(); t["lender_members"]!.push({ user_id: "officer", lender_org_id: "agency" });
    expect((await resolvePersonalBook(fake(t), "officer")).id).toBe("shared");
  });
  it("refuses accounts without a workspace and books in a workspace they left", async () => {
    const { resolvePersonalBook } = await import("./personal-book");
    await expect(resolvePersonalBook(fake(base()), "stranger")).rejects.toThrow("workspace");
    const t = base(); t["lender_members"] = [{ user_id: "officer", lender_org_id: "bank" }];
    await expect(resolvePersonalBook(fake(t), "officer")).rejects.toThrow("membership");
    expect(t["lender_portfolios"]).toHaveLength(1);
  });
});
