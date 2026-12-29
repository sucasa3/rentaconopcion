import { EmailCodeForm } from "@/components/email-code-form";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { useLanguage } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { getMyWorkspace } from "@/lib/business.functions";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { readPendingHome } from "@/lib/pending-home";

export const Route = createFileRoute("/auth")({
  validateSearch: z.object({ forgot: z.coerce.string().max(4).optional() }),
  head: () => ({
    meta: [
      { title: "Sign in — SuCasa" },
      { name: "description", content: "Sign in or create your SuCasa account." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { t, language } = useLanguage();
  const [pendingEmail, setPendingEmail] = useState("");
  const search = Route.useSearch();
  const [forgot, setForgot] = useState(search.forgot === "1");

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim()) return setError(t("auth.reset_need_email"));
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);
    if (error) setError(error.message);
    else setNotice(t("auth.reset_sent", { email: email.trim() }));
  }

  // Agents and lenders go straight to their business dashboard; homeowners home.
  async function landing() {
    // Return to a pending team invitation after sign-in (same-origin path only).
    const next = typeof window !== "undefined" ? sessionStorage.getItem("sucasa.after_auth") : null;
    if (next && next.startsWith("/team-invite?")) {
      sessionStorage.removeItem("sucasa.after_auth");
      return next as "/dashboard";
    }
    try {
      const { home } = await getMyWorkspace();
      // A homeowner who entered an address before signing in finishes there;
      // /onboarding sends anyone who already has a saved home straight to Home.
      if (home === "/dashboard" && readPendingHome()) return "/onboarding" as "/dashboard";
      return home as "/agent" | "/lender" | "/admin" | "/dashboard";
    } catch {
      return "/dashboard" as const;
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session) navigate({ to: await landing() });
    });
  }, [navigate]);


  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "signup") {
        const { data: signed, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: new URL("/auth", window.location.origin).href,
            data: { full_name: fullName },
          },
        });
        if (error) throw error;
        // Email confirmation pending: not signed in yet, so don't navigate.
        if (!signed.session) {
          setPendingEmail(email.trim());
          setNotice(t("auth.check_email"));
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      router.invalidate();
      navigate({ to: await landing() });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    setError(null);
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
    });
    if (result.error) setError(result.error.message ?? "Google sign-in failed");
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1 px-5 py-12">
        <div className="mx-auto max-w-md">
          <div className="rounded-3xl border border-border bg-card p-8 shadow-soft">
            <h1 className="text-2xl font-semibold tracking-tight">
              {mode === "signin" ? "Welcome back" : "Create your account"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {mode === "signin"
                ? "Sign in to manage your home."
                : "Start your SuCasa home profile in seconds."}
            </p>

            <button
              onClick={handleGoogle}
              type="button"
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-full border border-border bg-background px-4 py-2.5 text-sm font-medium hover:bg-secondary"
            >
              Continue with Google
            </button>

            <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
              <div className="h-px flex-1 bg-border" /> or <div className="h-px flex-1 bg-border" />
            </div>

            {notice && <p role="status" className="mb-3 rounded-2xl bg-secondary p-3 text-sm text-foreground">{notice}</p>}
            {notice && pendingEmail && !forgot && mode === "signup" && (
              <EmailCodeForm email={pendingEmail} language={language} onVerified={() => window.location.replace("/auth")} />
            )}
            {forgot ? (
              <form onSubmit={handleForgot} className="space-y-3">
                <input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-2xl border border-border bg-background px-4 py-2.5 text-sm outline-none focus:border-primary" />
                {error && <p className="text-sm text-destructive">{error}</p>}
                <button disabled={loading} type="submit" className="w-full rounded-full gradient-brand px-4 py-2.5 text-sm font-semibold text-white shadow-soft disabled:opacity-60">
                  {loading ? "…" : t("auth.forgot")}
                </button>
                <button type="button" onClick={() => { setForgot(false); setNotice(null); }} className="w-full text-sm font-medium text-primary">{t("pro.submit_signin")}</button>
              </form>
            ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              {mode === "signup" && (
                <input
                  type="text"
                  required
                  placeholder="Full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-2xl border border-border bg-background px-4 py-2.5 text-sm outline-none focus:border-primary"
                />
              )}
              <input
                type="email"
                required
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-2xl border border-border bg-background px-4 py-2.5 text-sm outline-none focus:border-primary"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-2xl border border-border bg-background px-4 py-2.5 text-sm outline-none focus:border-primary"
              />
              {error && <p className="text-sm text-destructive">{error}</p>}
              <button
                disabled={loading}
                type="submit"
                className="w-full rounded-full gradient-brand px-4 py-2.5 text-sm font-semibold text-white shadow-soft disabled:opacity-60"
              >
                {loading ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
              </button>
              {mode === "signin" && (
                <button type="button" onClick={() => { setForgot(true); setError(null); }} className="w-full text-xs font-medium text-primary">{t("auth.forgot")}</button>
              )}
            </form>
            )}

            <p className="mt-5 text-center text-sm text-muted-foreground">
              {mode === "signin" ? (
                <>
                  New to SuCasa?{" "}
                  <button onClick={() => setMode("signup")} className="font-medium text-primary">
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{" "}
                  <button onClick={() => setMode("signin")} className="font-medium text-primary">
                    Sign in
                  </button>
                </>
              )}
            </p>
            <div className="mt-5 border-t border-border pt-4 text-center text-xs text-muted-foreground">
              {t("auth.pro_prompt")}{" "}
              <Link to="/lender-start" className="font-medium text-primary">{t("auth.pro_lender")}</Link>
              {" · "}
              <Link to="/agent-start" className="font-medium text-primary">{t("auth.pro_agent")}</Link>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
