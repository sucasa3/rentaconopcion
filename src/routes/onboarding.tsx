import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { SiteHeader } from "@/components/site-header";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, MapPin } from "lucide-react";
import { getMyHomeIntel } from "@/lib/property-intel.functions";
import { HOME_INTEL_CLASSES, HOME_INTEL_QUERY_KEY } from "@/hooks/use-home-intel";
import { supabase } from "@/integrations/supabase/client";
import { AddressAutocomplete, type AddressValue } from "@/components/address-autocomplete";
import { useLanguage, type Language } from "@/lib/i18n";
import {
  EMPTY_ADDRESS,
  clearPendingHome,
  formatAddressLine,
  isCompleteAddress,
  parseAddressLine,
  readPendingHome,
  writePendingHome,
} from "@/lib/pending-home";

export const Route = createFileRoute("/onboarding")({
  head: () => ({
    meta: [
      { title: "Save Your Home Profile — SuCasa" },
      { name: "description", content: "Enter your address and create your free SuCasa Home Profile." },
      { property: "og:title", content: "Save Your Home Profile — SuCasa" },
      { property: "og:description", content: "Enter your address and create your free SuCasa Home Profile." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Onboarding,
});

type Step = "address" | "account";

/** How long signup waits for the first property records before opening Home anyway. */
const RECORDS_WAIT_MS = 8000;

function Onboarding() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { language, setLanguage, t } = useLanguage();
  // undefined until this browser's saved address and session have been read.
  const [step, setStep] = useState<Step | undefined>(undefined);
  const [home, setHome] = useState<AddressValue>(EMPTY_ADDRESS);
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [emailTaken, setEmailTaken] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fetchIntel = useServerFn(getMyHomeIntel);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const pending = readPendingHome();
      const { data } = await supabase.auth.getUser();
      const user = data.user;
      let saved: { address: string | null; full_name: string | null; phone: string | null } | null = null;
      if (user) {
        const res = await supabase.from("profiles").select("address, full_name, phone").eq("id", user.id).maybeSingle();
        saved = res.data ?? null;
      }
      if (!alive) return;
      // Someone who already has a home on file never restarts signup; address
      // changes for an existing profile stay in Account.
      if (user && saved?.address) {
        clearPendingHome();
        void navigate({ to: "/dashboard", replace: true });
        return;
      }
      if (user) {
        setSignedIn(true);
        setForm({
          name: saved?.full_name || (user.user_metadata?.["full_name"] as string | undefined) || "",
          email: user.email ?? "",
          phone: saved?.phone ?? "",
        });
      }
      if (pending) setHome(pending);
      setStep(pending && isCompleteAddress(pending) ? "account" : "address");
    })();
    return () => {
      alive = false;
    };
  }, [navigate]);

  const continueFromAddress = () => {
    setError(null);
    // A full line pasted into the street field is split; otherwise the explicit fields win.
    const typed = parseAddressLine(home.street);
    const next = home.city || home.zip || !typed.city ? home : typed;
    if (!isCompleteAddress(next)) {
      setError(t(next.street.trim().length > 2 ? "ob.err.city_state" : "pub.home.v2.address_required"));
      return;
    }
    setHome(next);
    writePendingHome(next);
    setStep("account");
  };

  const submit = async () => {
    if (submitting) return;
    setError(null);
    setNotice(null);
    setEmailTaken(false);

    if (!isCompleteAddress(home)) {
      setStep("address");
      setError(t("ob.err.city_state"));
      return;
    }
    if (!form.name.trim()) return setError(t("ob.err.name"));
    if (!signedIn) {
      if (!form.email.trim()) return setError(t("ob.err.email"));
      if (password.length < 6) return setError(t("ob.err.password"));
      if (password !== confirmPassword) return setError(t("ob.err.password_match"));
    }

    setSubmitting(true);
    try {
      if (!signedIn) {
        const { error: signUpError } = await supabase.auth.signUp({
          email: form.email.trim(),
          password,
          options: {
            // Returning from the confirmation email lands back here, where the
            // address entered above is still waiting.
            emailRedirectTo: `${window.location.origin}/onboarding`,
            data: { full_name: form.name.trim() },
          },
        });
        if (signUpError) {
          const msg = signUpError.message || "";
          if (/already|registered|exists/i.test(msg)) {
            setEmailTaken(true);
            setError(t("ob.err.email_taken"));
          } else {
            setError(msg || t("ob.err.generic"));
          }
          setSubmitting(false);
          return;
        }
      }

      const { data: userRes } = await supabase.auth.getUser();
      const user = userRes.user;
      if (!user) {
        // Account created but no session yet (email confirmation required).
        setSubmitting(false);
        setNotice(t("ob.err.confirm_email"));
        return;
      }

      const upRes = await supabase.from("profiles").upsert(
        {
          id: user.id,
          full_name: form.name.trim() || null,
          email: form.email.trim() || user.email || null,
          phone: form.phone.trim() || null,
          address: home.street.trim().replace(/[.,\s]+$/, ""),
          city: home.city.trim() || null,
          state: home.state.trim().toUpperCase() || null,
          zip: home.zip.trim() || null,
          language,
          last_activity_at: new Date().toISOString(),
        },
        { onConflict: "id" },
      );
      if (upRes.error) {
        console.log("[onboarding] profile save error", upRes.error.message);
        setError(t("ob.err.unknown"));
        setSubmitting(false);
        return;
      }
      clearPendingHome();

      // The first property-records request starts only here: signed in, for the
      // address just saved. It is the same request Home makes, kept under Home's
      // own key, so Home reuses it instead of asking again — and nothing cached
      // for an earlier address or an address-less profile is carried over.
      queryClient.removeQueries({ queryKey: HOME_INTEL_QUERY_KEY });
      const records = queryClient
        .prefetchQuery({
          queryKey: HOME_INTEL_QUERY_KEY,
          queryFn: () => fetchIntel({ data: { classes: [...HOME_INTEL_CLASSES], revenueSource: "signup_enrichment" } }),
          staleTime: 10 * 60_000,
        })
        .catch(() => undefined);
      await Promise.race([records, new Promise((resolve) => setTimeout(resolve, RECORDS_WAIT_MS))]);
    } catch (e) {
      console.log("[onboarding] submit error", e);
      setError(t("ob.err.unknown"));
      setSubmitting(false);
      return;
    }
    void navigate({ to: "/dashboard" });
  };

  const stepNumber = step === "account" ? 2 : 1;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1 px-5 py-10">
        <div className="mx-auto max-w-xl">
          <div className="mb-6">
            <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground">
              <span>{t("ob.step_of", { current: stepNumber, total: 2 })}</span>
              <span>{t(step === "account" ? "ob.step.account" : "ob.step.home")}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
              <div className="h-full gradient-brand transition-all" style={{ width: `${stepNumber * 50}%` }} />
            </div>
          </div>

          <div className="rounded-3xl border border-border bg-card p-6 shadow-soft sm:p-8">
            {step === undefined && <div className="h-40" aria-busy="true" />}

            {step === "address" && (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  continueFromAddress();
                }}
              >
                <Header title={t("ob.addr.title")} desc={t("ob.addr.desc")} />
                <Field label={t("ob.field.address")}>
                  <AddressAutocomplete value={home} onChange={setHome} autoFocus />
                </Field>
                <ErrorNote error={error} />
                <div className="flex items-center justify-between gap-3 pt-2">
                  <Link to="/" className="inline-flex items-center gap-1.5 rounded-full border border-border px-5 py-2.5 text-sm font-medium">
                    <ArrowLeft className="h-4 w-4" /> {t("common.home")}
                  </Link>
                  <button type="submit" className="inline-flex items-center gap-1.5 rounded-full gradient-brand px-6 py-2.5 text-sm font-semibold text-white shadow-soft">
                    {t("common.continue")} <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </form>
            )}

            {step === "account" && (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit();
                }}
              >
                <Header title={t("ob.account.title")} desc={t("ob.account.desc")} />

                <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-secondary/50 px-4 py-3">
                  <MapPin className="h-4 w-4 shrink-0 text-primary" />
                  <p className="min-w-0 text-sm font-medium text-foreground" data-testid="selected-address">{formatAddressLine(home)}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setNotice(null);
                      setStep("address");
                    }}
                    className="shrink-0 text-sm font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    {t("ob.edit_address")}
                  </button>
                </div>

                <Field label={t("ob.field.full_name")}>
                  <input className={inputCls} autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t("ob.ph.name")} />
                </Field>
                <Field label={t("ob.field.email")}>
                  <input type="email" className={inputCls} autoComplete="email" readOnly={signedIn} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder={t("ob.ph.email")} />
                </Field>
                <Field label={t("ob.field.phone_optional")}>
                  <input type="tel" className={inputCls} autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder={t("ob.ph.phone")} />
                </Field>
                {!signedIn && (
                  <>
                    <Field label={t("ob.field.password")}>
                      <input type="password" autoComplete="new-password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("ob.ph.password")} />
                    </Field>
                    <Field label={t("ob.field.confirm_password")}>
                      <input type="password" autoComplete="new-password" className={inputCls} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder={t("ob.ph.confirm")} />
                    </Field>
                  </>
                )}

                <div>
                  <span className="mb-1.5 block text-xs font-medium text-muted-foreground">{t("ob.field.language")}</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(["en", "es"] as Language[]).map((l) => (
                      <button
                        key={l}
                        type="button"
                        aria-pressed={language === l}
                        onClick={() => {
                          void setLanguage(l);
                        }}
                        className={`rounded-2xl border px-4 py-3 text-sm transition ${language === l ? "border-primary bg-primary/5 text-primary" : "border-border text-foreground hover:bg-secondary"}`}
                      >
                        {l === "en" ? t("common.english") : t("common.spanish")}
                      </button>
                    ))}
                  </div>
                </div>

                {notice && <p role="status" className="rounded-2xl bg-secondary p-4 text-sm text-foreground">{notice}</p>}
                <ErrorNote error={error}>
                  {emailTaken && (
                    <>
                      {" "}
                      <Link to="/auth" className="font-semibold underline">{t("ob.sign_in_instead")}</Link>
                    </>
                  )}
                </ErrorNote>

                <button type="submit" disabled={submitting} className="inline-flex h-12 w-full items-center justify-center gap-1.5 rounded-full gradient-brand px-6 text-sm font-semibold text-white shadow-soft disabled:opacity-60">
                  {submitting ? t("ob.opening") : t(signedIn ? "ob.view_profile" : "ob.create_account")}
                  {!submitting && <ArrowRight className="h-4 w-4" />}
                </button>
                {!signedIn && (
                  <p className="text-center text-sm text-muted-foreground">
                    {t("ob.have_account")}{" "}
                    <Link to="/auth" className="font-medium text-primary">{t("ob.sign_in_instead")}</Link>
                  </p>
                )}
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

const inputCls = "w-full rounded-2xl border border-border bg-background px-4 py-3 text-sm outline-hidden transition focus:border-primary focus:ring-2 focus:ring-primary/20 read-only:bg-secondary read-only:text-muted-foreground";

function Header({ title, desc }: { title: string; desc: string }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
    </div>
  );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
function ErrorNote({ error, children }: { error: string | null; children?: React.ReactNode }) {
  if (!error) return null;
  return (
    <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
      {error}
      {children}
    </div>
  );
}
