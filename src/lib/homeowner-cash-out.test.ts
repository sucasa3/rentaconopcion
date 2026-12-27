import { describe, expect, it } from "vitest";
import { homeownerCashOutIllustration as estimate } from "./homeowner-cash-out";
describe("borrowing illustration boundaries", () => {
  it("uses the existing 80% scenario for a confirmed paid-off home", () => {
    expect(estimate({ value: 608817, balance: 0, equityState: "paid_off" })).toBe(487054);
  });
  it.each(["unknown", "if_paid_off"] as const)("does not infer zero debt for %s", equityState => {
    expect(estimate({value:608817,balance:0,equityState})).toBeNull();
  });
  it.each([null,0,-1,NaN,Infinity])("rejects unusable value %s", value=>{
    expect(estimate({value,balance:0,equityState:"paid_off"})).toBeNull();
  });
  it.each([null,-1,NaN,Infinity])("rejects unusable debt %s", balance=>{
    expect(estimate({value:608817,balance,equityState:"known"})).toBeNull();
  });
});
