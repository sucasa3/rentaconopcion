import { describe, expect, it } from "vitest";
import { render } from "@react-email/render";
import * as React from "react";
import { audiencePath, formatDay, formatMoney, lastServiceDay, officeTypesFor, packageFeatures, waveCount, waveLine, type PublicPackage } from "../christmas-package";
import { template } from "../email-templates/package-onboarding";

const pkg = (over: Partial<PublicPackage>): PublicPackage => ({ key: "starter", name: "Starter", priceCents: 59700, activations: 500, waves: 1, termMonths: 12, lenderStaffUsers: 2, lenderReviewRecords: 0, ...over });

describe("Christmas package wording", () => {
  it("writes prices and waves the way the cards promise", () => {
    expect(formatMoney(59700)).toBe("$597");
    expect(formatMoney(199700)).toBe("$1,997");
    expect(waveLine(1, "en")).toBe("One invitation wave");
    expect(waveLine(2, "en")).toBe("Two invitation waves sharing the same activation allowance");
    expect(waveCount(1, "en")).toBe("1 invitation wave");
    expect(waveCount(2, "en")).toBe("2 invitation waves");
    expect(waveCount(1, "es")).toBe("1 ronda de invitaciones");
  });

  it("a term bought on December 9 serves through December 8 a year later", () => {
    expect(lastServiceDay("2027-12-09")).toBe("2027-12-08");
    expect(formatDay("2026-12-09", "en")).toBe("December 9, 2026");
    expect(formatDay("2027-12-08", "es")).toBe("8 de diciembre de 2027");
  });

  it("each page sells only its own office types", () => {
    expect(officeTypesFor("lender")).toEqual(["lender"]);
    expect(officeTypesFor("closing")).toEqual(["title", "attorney"]);
    expect(audiencePath("lender")).toBe("/lenders/offer");
    expect(audiencePath("attorney")).toBe("/christmas-gift");
  });

  it("the borrower review appears only for lenders on packages that include it", () => {
    const review = /review of up to 100 borrower records/;
    expect(packageFeatures(pkg({}), "lender", "en").some((f) => review.test(f))).toBe(false);
    expect(packageFeatures(pkg({ lenderReviewRecords: 100 }), "lender", "en").some((f) => review.test(f))).toBe(true);
    expect(packageFeatures(pkg({ lenderReviewRecords: 100 }), "closing", "en").some((f) => review.test(f))).toBe(false);
  });
});

describe("onboarding email", () => {
  const data = { firstName: "Pat", officeName: "Fictional Title Co", packageName: "Plus", activations: 2500, waves: 2, startsOn: "2026-12-09", serviceThrough: "2027-12-08", amountPaidCents: 199700 };
  const text = (d: Record<string, unknown>) => render(React.createElement(template.component, d), { plainText: true });

  it("shows the purchase, the second-wave note for two waves, and the reply-first upload wording", async () => {
    const out = await text(data);
    expect(out).toContain("Hi Pat,");
    expect(out).toContain("Up to 2,500 homeowner activations");
    expect(out).toContain("2 invitation waves");
    expect(out).toContain("December 9, 2026 through December 8, 2027");
    expect(out).toContain("Total paid: $1,997");
    expect(out).toContain("Your package includes a second invitation wave");
    expect(out).toContain("Reply when your list is ready");
  });

  it("uses the singular and omits the second-wave note for one wave", async () => {
    const out = await text({ ...data, packageName: "Starter", activations: 500, waves: 1, amountPaidCents: 59700 });
    expect(out).toContain("1 invitation wave");
    expect(out).not.toContain("1 invitation waves");
    expect(out).not.toContain("second invitation wave");
  });

  it("is sent in Spanish for a Spanish purchase", async () => {
    const out = await text({ ...data, lang: "es" });
    expect(out).toContain("Hola, Pat:");
    expect(out).toContain("2 rondas de invitaciones");
    expect((template.subject as (d: Record<string, unknown>) => string)({ lang: "es" })).toBe("Preparemos sus invitaciones de SuCasa");
    expect((template.subject as (d: Record<string, unknown>) => string)({})).toBe("Let’s get your SuCasa homeowner invitations ready");
  });
});
