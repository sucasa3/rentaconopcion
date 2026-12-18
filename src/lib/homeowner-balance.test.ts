import { describe, expect, it } from "vitest";
import { amortizedBalance, resolveHomeownerDebt, scheduledPayments } from "./homeowner-balance";

const NOW = new Date("2026-12-18T04:00:00Z");
// 2138 Gunstock Dr, as saved: the "balance" fields repeat the original principal.
const GUNSTOCK = {
  hasRecord: true,
  loanAmount: 139_000,
  originationDate: "2016-09-15T00:00:00.000Z",
  interestRate: 3.41,
  loanType: "New Conventional",
  termYears: 30,
  termMonths: 360,
  openLienCount: 2,
  totalOpenLienBalance: 139_000,
  currentBalance: 139_000,
  lienStatus: "confirmed_open",
  liens: [{ balance: null }, { balance: null }],
};

describe("homeowner mortgage balance", () => {
  it("counts 123 scheduled payments and about $106,337 remaining for the recorded 2016 loan", () => {
    expect(scheduledPayments(GUNSTOCK.originationDate, NOW)).toBe(123);
    const balance = amortizedBalance(139_000, 3.41, 360, 123);
    expect(Math.abs(balance - 106_337)).toBeLessThan(25);
    const debt = resolveHomeownerDebt({ mortgage: GUNSTOCK, value: 499_604, now: NOW });
    expect(debt).toMatchObject({ record: "open", source: "amortized", balance });
    expect(debt.balance).not.toBe(139_000);
  });

  it("uses a first payment date when one is on record", () => {
    expect(scheduledPayments("2016-09-15", NOW, "2016-11-01")).toBe(122);
  });

  it("puts the homeowner's own answer first, and keeps zero apart from unknown", () => {
    expect(resolveHomeownerDebt({ mortgage: GUNSTOCK, propertyDebt: 98_000, now: NOW })).toMatchObject({ balance: 98_000, source: "homeowner" });
    expect(resolveHomeownerDebt({ mortgage: GUNSTOCK, propertyDebt: 0, now: NOW })).toMatchObject({ balance: 0, source: "homeowner" });
    expect(resolveHomeownerDebt({ mortgage: null, paidOff: true, now: NOW })).toMatchObject({ balance: 0, source: "homeowner" });
    expect(resolveHomeownerDebt({ mortgage: null, now: NOW })).toMatchObject({ record: "missing", balance: null });
  });

  it("keeps a reported balance that is below the original principal", () => {
    const debt = resolveHomeownerDebt({ mortgage: { ...GUNSTOCK, openLienCount: 1, totalOpenLienBalance: 101_250, currentBalance: 101_250 }, now: NOW });
    expect(debt).toMatchObject({ balance: 101_250, source: "reported" });
  });

  it.each([
    ["HELOC", { loanType: "HELOC" }],
    ["credit line", { loanType: "Revolving Credit Line" }],
    ["interest-only", { loanType: "Conventional Interest Only" }],
    ["adjustable", { loanType: "Conventional ARM" }],
    ["modified", { loanType: "Loan Modification" }],
    ["unknown type", { loanType: null }],
    ["no rate", { interestRate: null }],
    ["no term", { termMonths: null, termYears: null }],
    ["no date", { originationDate: null }],
  ])("never amortizes or shows the original principal for a %s loan", (_name, patch) => {
    const debt = resolveHomeownerDebt({ mortgage: { ...GUNSTOCK, ...patch }, now: NOW });
    expect(debt).toMatchObject({ record: "open", balance: null, source: null });
  });

  it("treats a $550 million filing as unreliable, never as a home loan or as paid off", () => {
    const debt = resolveHomeownerDebt({
      mortgage: {
        hasRecord: true, loanAmount: 550_627_179, originationDate: "2024-08-13", interestRate: 6.86, loanType: "New Conventional",
        termMonths: 60, openLienCount: 1, totalOpenLienBalance: 550_627_179, currentBalance: 550_627_179, lienStatus: "confirmed_open",
        liens: [{ balance: 550_627_179 }],
      },
      value: 182_796,
      now: NOW,
    });
    expect(debt).toMatchObject({ record: "unreliable", balance: null, source: null });
  });

  it("reads an empty search as 'none found', and a recent sale as still unknown", () => {
    const empty = { hasRecord: false, loanAmount: null, openLienCount: 0, lienStatus: "unconfirmed", liens: [] };
    expect(resolveHomeownerDebt({ mortgage: empty, daysSinceSale: 5000, now: NOW })).toMatchObject({ record: "none_found", balance: null });
    expect(resolveHomeownerDebt({ mortgage: empty, daysSinceSale: 30, now: NOW })).toMatchObject({ record: "missing", balance: null });
  });
});
