import { describe, expect, it } from "vitest";
import { matchContactOnly, rosterResults, type ContactOnlyRow } from "../staged-contacts";

const contact = (over: Partial<ContactOnlyRow>): ContactOnlyRow => ({
  id: "c1", batchId: "b1", name: "Jeff Davis", phone: "6785550108", email: null,
  edited: false, canEdit: true, searchCount: 0, ...over,
});
const contacts = [contact({}), contact({ id: "c2", name: "Ana Ruiz", phone: null, email: "ana@example.com" })];

describe("roster results area", () => {
  it("never reports nothing found when a retained contact matches the search", () => {
    const r = rosterResults(0, contacts, "jeff davis");
    expect(r.contactMatches.map((c) => c.id)).toEqual(["c1"]);
    expect(r.showNoMatch).toBe(false);
    expect(r.contactsFirst).toBe(true);
  });

  it("reports nothing found only when neither homes nor contacts match", () => {
    expect(rosterResults(0, contacts, "nobody here").showNoMatch).toBe(true);
    expect(rosterResults(3, contacts, "nobody here").showNoMatch).toBe(false);
  });

  it("keeps contacts out of the home count and under the list when not searching", () => {
    const r = rosterResults(132, contacts, "  ");
    expect(r.searching).toBe(false);
    expect(r.contactsFirst).toBe(false);
    expect(r.contactMatches).toHaveLength(2);
  });

  it("an empty property filter with no search still says no homes match", () => {
    expect(rosterResults(0, contacts, "").showNoMatch).toBe(true);
  });

  it("matches contacts by name, email and phone digits", () => {
    expect(matchContactOnly(contacts, "(678) 555")).toHaveLength(1);
    expect(matchContactOnly(contacts, "ANA@")).toHaveLength(1);
    expect(matchContactOnly(contacts, "67")).toHaveLength(0);
  });
});
