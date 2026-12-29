import { createFileRoute } from "@tanstack/react-router";
import { EmailCodeForm } from "@/components/email-code-form";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getClaimPreview } from "@/lib/homeowner-claim.functions";
import { supabase } from "@/integrations/supabase/client";
import { emailAuthAction, emailClaimReturnPath } from "@/lib/auth-email-navigation";
import { translate } from "@/lib/i18n";
import { Button } from "@/components/ui/button";

/**
 * Corporate email scanners open every link in an email. Sign-in emails link
 * here instead of straight to the one-time verify URL, so a scanner's visit
 * consumes nothing: the token is used only when a person presses the button.
 */
export const Route = createFileRoute("/auth_/continue")({
  validateSearch: (s: Record<string, unknown>): { to?: string; lang?: string } => ({
    to: typeof s["to"] === "string" ? (s["to"] as string) : undefined,
    lang: s["lang"] === "es" ? "es" : "en",
  }),
  head: () => ({
    meta: [
      { title: "Continue signing in · SuCasa" },
      { name: "description", content: "Confirm to continue signing in to SuCasa." },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
      { property: "og:title", content: "Continue signing in · SuCasa" },
      { property: "og:description", content: "Confirm to continue signing in to SuCasa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Continue,
});

function Continue() {
  const { to, lang } = Route.useSearch();
  const service = import.meta.env.VITE_SUPABASE_URL ?? "";
  const [origin, setOrigin] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => setOrigin(window.location.origin), []);
  const action = emailAuthAction(to, service, origin);
  const gift = action?.kind === "claim" ? action : null;
  const preview = useServerFn(getClaimPreview);
  const { data, isLoading } = useQuery({
    queryKey: ["claim-preview", gift?.token],
    enabled: !!gift,
    queryFn: () => preview({ data: { token: gift!.token } }),
    retry: false,
  });
  const es = lang === "es";
  const language = es ? "es" : "en";
  const label = es ? "Iniciar sesión" : "Sign in";
  const finish = () => {
    let stored = null;
    try {
      stored = sessionStorage.getItem("sucasa.claim_return");
    } catch {
      /* optional */
    }
    window.location.replace(emailClaimReturnPath(to, service, location.origin, stored));
  };
  async function verify() {
    if (!gift || busy) return;
    setBusy(true);
    try {
      const result = await supabase.auth.verifyOtp(gift.otp);
      if (result.error || !result.data.session) setFailed(true);
      else finish();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  if (!origin || isLoading) return <main aria-busy="true" />;
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold text-foreground">
        {es ? "Continúa tu inicio de sesión" : "Continue signing in"}
      </h1>
      {gift && !data?.ok ? (
        <p role="alert">
          {translate(language, data?.reason === "expired" ? "claim.expired" : "claim.invalid")}
        </p>
      ) : (
        <>
          {action && !failed ? (
            <>
              <p className="text-sm text-muted-foreground">
                {es
                  ? "Toca el botón para terminar de iniciar sesión en SuCasa."
                  : "Tap the button to finish signing in to SuCasa."}
              </p>
              {action.kind === "claim" ? (
                <Button size="lg" disabled={busy} onClick={verify}>
                  {label}
                </Button>
              ) : (
                <form method="get" action={action.target.split("?")[0]} className="contents">
                  {[...new URL(action.target).searchParams].map(([k, v]) => (
                    <input key={k} type="hidden" name={k} value={v} />
                  ))}
                  <Button type="submit" size="lg">
                    {label}
                  </Button>
                </form>
              )}
              <p className="text-sm">{translate(language, "emailAccess.alternative")}</p>
            </>
          ) : (
            <p role="alert">
              {translate(language, failed ? "emailAccess.expired" : "emailAccess.invalid")}
            </p>
          )}
          {!busy && (
            <EmailCodeForm
              key={gift?.token}
              email={data?.ok ? (data.email ?? undefined) : undefined}
              language={language}
              onVerified={finish}
            />
          )}
        </>
      )}
      <a href={gift?.path ?? "/auth"} className="text-sm underline">
        {translate(language, gift ? "emailAccess.gift" : "emailAccess.back")}
      </a>
    </main>
  );
}
