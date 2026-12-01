import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/business.functions", () => ({ getMyWorkspace: vi.fn() }));
import { professionalDestinations } from "./site-header";

describe("public header professional destinations", () => {
  it("opens the agent workspace for an agent", () => {
    expect(professionalDestinations({ isAgent: true, isLender: false }).agent).toBe("/agent");
  });
  it("opens the lender workspace for a lender", () => {
    expect(professionalDestinations({ isAgent: false, isLender: true }).lender).toBe("/lender");
  });
  it("keeps both destinations for a dual professional", () => {
    expect(professionalDestinations({ isAgent: true, isLender: true })).toEqual({ agent: "/agent", lender: "/lender" });
  });
  it("keeps public pages for a homeowner", () => {
    expect(professionalDestinations({ isAgent: false, isLender: false })).toEqual({ agent: "/agents", lender: "/lenders" });
  });
  it("does not show professional destinations before account resolution", () => {
    expect(professionalDestinations()).toEqual({ agent: "/agents", lender: "/lenders" });
  });
});