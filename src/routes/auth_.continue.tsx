import { createFileRoute } from "@tanstack/react-router";
import { EmailCodeForm } from "@/components/email-code-form";
import { safeAuthVerifyTarget, emailClaimReturnPath } from "@/lib/auth-email-navigation";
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
  const target = safeAuthVerifyTarget(to, import.meta.env.VITE_SUPABASE_URL ?? "");
  const es = lang === "es";
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold text-foreground">{es ? "Continúa tu inicio de sesión" : "Continue signing in"}</h1>
      {target ? (
        <>
          <p className="text-sm text-muted-foreground">{es ? "Toca el botón para terminar de iniciar sesión en SuCasa." : "Tap the button to finish signing in to SuCasa."}</p>
          <form method="get" action={target.split("?")[0]} className="contents">
            {[...new URL(target).searchParams].map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <Button type="submit" size="lg">{es ? "Iniciar sesión" : "Sign in"}</Button>
          </form>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{translate(es ? "es" : "en", "emailAccess.invalid")}</p>
      )}
      {target && <p className="text-sm">{translate(es ? "es" : "en", "emailAccess.alternative")}</p>}
      <EmailCodeForm language={es ? "es" : "en"} onVerified={() => {
        let back: string | null = null;
        try { back = sessionStorage.getItem("sucasa.claim_return"); } catch { /* storage may be unavailable */ }
        window.location.assign(emailClaimReturnPath(to, import.meta.env.VITE_SUPABASE_URL ?? "", window.location.origin, back));
      }} />
      <a href="/auth" className="text-sm underline">{translate(es ? "es" : "en", "emailAccess.back")}</a>
    </main>
  );
}
