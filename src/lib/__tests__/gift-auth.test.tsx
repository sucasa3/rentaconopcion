import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { it, expect } from "vitest";
import {
  authContinueUrl,
  claimRedirect,
  claimLanguage,
  emailAuthAction,
  emailClaimReturnPath,
  hasAuthDestination,
} from "../auth-email-navigation";
import { resolveInviteOrigin } from "../invite-origin";
import { SignupEmail } from "../email-templates/signup";
import { MagicLinkEmail } from "../email-templates/magic-link";
import { AuthCodeRecovery } from "../email-templates/auth-code-recovery";

const prod = "https://sucasa.com";
const preview = "https://preview--rentaconopcion.lovable.app";
const service = "https://project.supabase.co";
const token = "signed.fixture-token";
const verify = (type: string, back: string) =>
  service +
  "/auth/v1/verify?" +
  new URLSearchParams({ token: "test-hash", type, redirect_to: back });

for (const origin of [prod, preview]) {
  for (const language of ["en", "es"] as const) {
    for (const type of ["signup", "magiclink"]) {
      it(`${type} ${language} on ${origin} carries the clicked gift into both verification paths`, () => {
        const back = claimRedirect(origin, token, language);
        const target = verify(type, back);
        expect(hasAuthDestination(target)).toBe(true);
        expect(claimLanguage(target)).toBe(language);
        const confirmationUrl = authContinueUrl(target, "en");
        const props = { confirmationUrl, language, token: "12345678", siteName: "SuCasa" };
        const html = renderToStaticMarkup(
          type === "signup" ? (
            <SignupEmail {...props} siteUrl={origin} recipient="recipient@example.test" />
          ) : (
            <MagicLinkEmail {...props} />
          ),
        );
        expect(html).toContain("12345678");
        if (origin === preview) expect(html).not.toMatch(/<a\b[^>]*href="https:\/\/sucasa\.com/);
        expect(html).toContain(confirmationUrl.replaceAll("&", "&amp;"));
        const link = new URL(confirmationUrl);
        expect(link.origin).toBe(origin);
        expect(link.searchParams.get("lang")).toBe(language);
        const to = link.searchParams.get("to");
        const path = "/claim?t=" + token + "&lang=" + language;
        expect(emailAuthAction(to, service, origin)).toEqual({
          kind: "claim",
          path,
          token,
          otp: { type, token_hash: "test-hash" },
        });
        expect(emailClaimReturnPath(to, service, origin, "/claim?t=older")).toBe(path);
        expect(emailClaimReturnPath(to, service, origin, null)).toBe(path);
        expect(emailAuthAction(to, service, origin === prod ? preview : prod)).toBeNull();
      });
    }
  }
}
it("keeps production gifts on the canonical host even with a conflicting origin hint", () => {
  expect(resolveInviteOrigin(prod + "/_serverFn", preview, prod)).toBe(prod);
  expect(claimRedirect("https://www.sucasa.com", token, "en")).toBe(
    prod + "/claim?t=" + token + "&lang=en",
  );
});
it.each([
  prod,
  preview,
  "https://id-preview--another.lovable.app/claim?t=test",
  "https://rentaconopcion.lovable.app",
  "https://sucasa.com/claim?t=a&t=b",
])("does not send a sign-in button for an ambiguous or missing destination %s", (back) => {
  expect(hasAuthDestination(verify("signup", back))).toBe(false);
});
it.each(["en", "es"] as const)(
  "offers code recovery in %s without sending users to a fallback domain",
  (language) => {
    const html = renderToStaticMarkup(<AuthCodeRecovery code="12345678" language={language} />);
    expect(html).toContain("12345678");
    expect(html).not.toContain("href=");
    expect(html).toContain(language === "es" ? "Vuelve" : "Return");
  },
);
it("rejects duplicate parameters and unrelated verification types", () => {
  const back = claimRedirect(prod, token, "en");
  for (const bad of [
    verify("recovery", back),
    verify("magiclink", back) + "&token=other",
    verify("signup", back) + "&redirect_to=" + preview,
  ])
    expect(emailAuthAction(bad, service, prod)).toBeNull();
});
