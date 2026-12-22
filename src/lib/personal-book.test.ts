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
        // Mirrors the unique index: one assigned book per member per organization.
        if (rows.some((r) => r["assigned_user_id"] === v["assigned_user_id"] && r["lender_org_id"] === v["lender_org_id"])) return { error: { message: "duplicate" } };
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
  /** One person who belongs to an agency and a bank, with a book only at the bank. */
  const both = (): T => ({
    ...base(),
    lender_members: [{ user_id: "owner", lender_org_id: "bank" }, { user_id: "owner", lender_org_id: "agency" }],
    lender_portfolios: [{ id: "shared", lender_org_id: "agency", assigned_user_id: "officer" }, { id: "bank-own", lender_org_id: "bank", assigned_user_id: "owner" }],
  });
  it("creates one book for an owner who has none, leaving other books alone, and never a second", async () => {
    const { resolvePersonalBook } = await import("./personal-book");
    const db = fake(base());
    const a = await resolvePersonalBook(db, "owner", { workspace: "agent" });
    const b = await resolvePersonalBook(db, "owner", { workspace: "agent" });
    expect(a).toMatchObject({ lender_org_id: "agency", assigned_user_id: "owner" });
    expect(b.id).toBe(a.id);
    expect(db.tables["lender_portfolios"]).toHaveLength(2);
    expect(db.tables["lender_portfolios"]![0]).toMatchObject({ id: "shared", assigned_user_id: "officer" });
  });
  it("keeps agent gifts in the agent workspace and lender gifts in the lender workspace", async () => {
    const { resolvePersonalBook } = await import("./personal-book");
    const db = fake(both());
    expect((await resolvePersonalBook(db, "owner", { workspace: "lender" })).id).toBe("bank-own");
    const agent = await resolvePersonalBook(db, "owner", { workspace: "agent" });
    expect(agent).toMatchObject({ lender_org_id: "agency", assigned_user_id: "owner" });
    expect(agent.id).not.toBe("bank-own");
    expect((await resolvePersonalBook(db, "owner", { orgId: "agency", workspace: "agent" })).id).toBe(agent.id);
    expect((await resolvePersonalBook(db, "owner", { orgId: "bank" })).id).toBe("bank-own");
    // One book per workspace, and the existing ones are untouched.
    expect(db.tables["lender_portfolios"]).toHaveLength(3);
    expect(db.tables["lender_portfolios"]!.slice(0, 2)).toEqual(both()["lender_portfolios"]);
  });
  it("returns the caller's existing book and never another member's", async () => {
    const { resolvePersonalBook } = await import("./personal-book");
    const t = base(); t["lender_members"]!.push({ user_id: "officer", lender_org_id: "agency" });
    expect((await resolvePersonalBook(fake(t), "officer")).id).toBe("shared");
  });
  it("refuses accounts without a workspace, another organization, and a mismatched workspace type", async () => {
    const { resolvePersonalBook } = await import("./personal-book");
    await expect(resolvePersonalBook(fake(base()), "stranger")).rejects.toThrow("workspace");
    const t = base();
    await expect(resolvePersonalBook(fake(t), "owner", { orgId: "bank" })).rejects.toThrow("membership");
    await expect(resolvePersonalBook(fake(t), "owner", { orgId: "agency", workspace: "lender" })).rejects.toThrow("membership");
    await expect(resolvePersonalBook(fake(t), "owner", { workspace: "lender" })).rejects.toThrow("workspace");
    // A book in a workspace the caller left is never used.
    const left = base(); left["lender_members"] = [{ user_id: "officer", lender_org_id: "bank" }];
    expect(await resolvePersonalBook(fake(left), "officer", { workspace: "lender" })).toMatchObject({ lender_org_id: "bank" });
    expect(left["lender_portfolios"]![0]).toMatchObject({ id: "shared", lender_org_id: "agency" });
    expect(t["lender_portfolios"]).toHaveLength(1);
  });
});
