import { claimRedirect } from "@/lib/auth-email-navigation";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { translate, useLanguage, type TranslationKey } from "@/lib/i18n";
import { Loader2, Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { claimHomeowner, getClaimAddress, getClaimPreview } from "@/lib/homeowner-claim.functions";
import { AddressAutocomplete, type AddressValue } from "@/components/address-autocomplete";
import { EMPTY_ADDRESS, isCompleteAddress, parseAddressLine } from "@/lib/pending-home";
import { HOME_INTEL_QUERY_KEY } from "@/hooks/use-home-intel";
import { EmailCodeForm } from "@/components/email-code-form";

export const Route = createFileRoute("/claim")({
  validateSearch: z.object({ t: z.string().optional(), lang: z.enum(["en","es"]).optional().catch(undefined) }),
  head: () => ({
    meta: [
      { title: "Claim your SuCasa Home Record" },
      { name: "description", content: "Confirm your home and claim the free Home Record your agent or loan officer prepared." },
      { property: "og:title", content: "Claim your SuCasa Home Record" },
      { property: "og:description", content: "Confirm your home and start tracking value and upkeep." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ClaimPage,
});

function ClaimPage() {
  const { t: token, lang } = Route.useSearch();
  const navigate = useNavigate();
  const current = useLanguage();
  const language = lang ?? current.language;
  const t: typeof current.t = (key, vars) => translate(language, key, vars);
  const reason = (key?: string) => t(({ expired: "claim.expired", replaced: "claim.replaced", invalid: "claim.invalid", email_mismatch: "claim.email_mismatch", already_claimed: "claim.already_claimed", need_address: "claim.need_address", existing_home: "claim.existing_home" } as Record<string, TranslationKey>)[key ?? "invalid"] ?? "claim.failed");
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const hash = new URLSearchParams(location.hash.slice(1));
    if (hash.has("error") || hash.has("error_code")) {
      setExpired(true);
      history.replaceState(history.state, "", location.pathname + location.search);
    }
  }, []);
  const [authError, setAuthError] = useState(false);
  const [sending, setSending] = useState(false);
  const previewFn = useServerFn(getClaimPreview);
  const claimFn = useServerFn(claimHomeowner);
  const [userEmail, setUserEmail] = useState<string | null | undefined>(undefined);
  const [homeCorrect, setHomeCorrect] = useState<boolean | null>(null);
  const [corrected, setCorrected] = useState("");
  const [connect, setConnect] = useState<"accept" | "decline" | null>(null);
  const [sent, setSent] = useState(false);
  const [sentEmail, setSentEmail] = useState("");
  const [resendReady, setResendReady] = useState(true);
  useEffect(() => { if (resendReady) return; const timer = setTimeout(() => setResendReady(true), 60000); return () => clearTimeout(timer); }, [resendReady]);
  const [home, setHome] = useState<AddressValue>(EMPTY_ADDRESS);
  const [signInEmail, setSignInEmail] = useState("");
  const queryClient = useQueryClient();
  // A full line pasted into the street field is split; otherwise the explicit fields win.
  const typedHome = parseAddressLine(home.street);
  const giftHome = home.city || home.zip || !typedHome.city ? home : typedHome;

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserEmail(data.user?.email ?? null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUserEmail(session?.user?.email ?? null));
    return () => subscription.unsubscribe();
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ["claim-preview", token],
    enabled: Boolean(token),
    queryFn: () => previewFn({ data: { token: token! } }),
  });

  const addressFn = useServerFn(getClaimAddress);
  const { data: addr, isError: addressError } = useQuery({
    queryKey: ["claim-address", token, userEmail],
    enabled: Boolean(token && userEmail && data?.ok),
    queryFn: () => addressFn({ data: { token: token! } }),
  });

  const claim = useMutation({
    mutationFn: () => claimFn({ data: data?.ok && data.needsAddress
      ? { token: token!, homeCorrect: true, address: giftHome, existingHome: addr?.ok ? addr.existingHome ?? undefined : undefined }
      : { token: token!, homeCorrect: homeCorrect!, ...(corrected ? { correctedAddress: corrected } : {}), ...(connect ? { connect } : {}) } }),
    onSuccess: (r) => { if (r.ok) {
      try { sessionStorage.removeItem("sucasa.claim_return"); } catch { /* optional */ }
      // Home asks for records for the address just saved, never an earlier answer.
      queryClient.removeQueries({ queryKey: HOME_INTEL_QUERY_KEY }); if (r.homeConfirmed) navigate({ to: "/dashboard" }); else navigate({ to: "/home-care", search: { onboarding: "review" } }); } },
  });

  const sendLink = async (email: string) => {
    if (!token) return;
    const here = claimRedirect(window.location.origin, token, language);
    setSending(true); setAuthError(false);
    try {
      try { sessionStorage.setItem("sucasa.claim_return", here); } catch { /* Navigation hint only: blocked storage must not prevent sign-in. */ }
      const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: here } });
      if (error) setAuthError(true); else { setExpired(false); setSentEmail(email); setSent(true); setResendReady(false); }
    } catch { setAuthError(true); } finally { setSending(false); }
  };
  const switchAccount = async () => {
    setAuthError(false);
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) { setAuthError(true); return; }
      queryClient.clear();
      window.location.reload();
    } catch { setAuthError(true); }
  };

  const giftPrivacy = (
    <p className="flex min-w-0 items-start gap-2 text-left text-sm text-muted-foreground">
      <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{t("claim.privacy")}</span>
    </p>
  );

  let body: React.ReactNode;
  if (!token) body = <p>{t("claim.open")}</p>;
  else if (isLoading || userEmail === undefined) body = <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />;
  else if (!data?.ok) body = <p>{reason((data as any)?.reason)}</p>;
  else if (!userEmail) {
    body = (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">{t("claim.welcome", { name: data.firstName })}</h1>
        {data.email ? (
          <p className="text-muted-foreground">{t("claim.invited", { agent: data.agentName, email: data.maskedEmail ?? "" })}</p>
        ) : (
          <p className="text-muted-foreground">{t("claim.email_intro", { agent: data.agentName })}</p>
        )}
        {data.needsAddress && giftPrivacy}
        {expired && <p role="alert">{t("emailAccess.expired")}</p>}
        {sent ? <div className="space-y-4">
          <p role="status" className="text-sm">{t("emailAccess.sent", { email: sentEmail })}</p>
          <EmailCodeForm email={sentEmail} language={language} onVerified={() => window.location.reload()} />
          <Button variant="outline" className="h-auto min-h-11 w-full whitespace-normal" disabled={sending || !resendReady} onClick={() => void sendLink(sentEmail)}>{t("emailAccess.resend")}</Button>
        </div> : data.email ? (
          <Button className="h-auto min-h-9 min-w-0 w-full whitespace-normal" disabled={sending} onClick={() => sendLink(data.email!)}>{t("claim.send")}</Button>
        ) : (
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (/^\S+@\S+\.\S+$/.test(signInEmail.trim())) void sendLink(signInEmail.trim()); }}>
            <Input className="text-base sm:text-sm" required type="email" autoComplete="email" aria-label={t("claim.email")} placeholder={t("claim.email")} value={signInEmail} onChange={(e) => setSignInEmail(e.target.value)} />
            <Button disabled={sending} type="submit" className="h-auto min-h-9 min-w-0 w-full whitespace-normal">{t("claim.send")}</Button>
          </form>
        )}
      </div>
    );
  } else if (addressError) body = <p role="alert">{t("claim.failed")}</p>;
  else if (!addr) body = <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />;
  else if (!addr.ok) body = <p>{reason(addr.reason)}</p>;
  else if (data.needsAddress && addr.existingHome) {
    body = <div className="space-y-4 text-left">
      <h1 className="text-2xl font-semibold">{t("claim.existing_title")}</h1>
      <p>{t("claim.existing_body")}</p>
      <p className="rounded-lg border p-3">{addr.existingHome}</p>
      <p className="text-sm text-muted-foreground">{t("claim.signed", { email: userEmail })}</p>
      {giftPrivacy}
      {claim.data && !claim.data.ok && <p role="alert">{reason(claim.data.reason)}</p>}
      <Button className="h-auto min-h-9 w-full whitespace-normal" disabled={claim.isPending} onClick={() => claim.mutate()}>{t("claim.continue_home")}</Button>
      <Button variant="outline" className="h-auto min-h-9 w-full whitespace-normal" disabled={claim.isPending} onClick={switchAccount}>{t("claim.switch")}</Button>
    </div>;
  } else if (data.needsAddress) {
    const ready = isCompleteAddress(giftHome);
    body = (
      <div className="space-y-6 text-left">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">{t("claim.gift_title", { name: data.firstName, agent: data.agentName })}</h1>
          <p className="text-muted-foreground">{t("claim.enter")}</p>
        </div>
        <AddressAutocomplete value={home} onChange={setHome} autoFocus />
        {giftPrivacy}
        {claim.data && !claim.data.ok && <p role="alert" className="text-sm text-destructive">{reason(claim.data.reason)}</p>}
        <Button className="h-auto min-h-9 min-w-0 w-full whitespace-normal" disabled={!ready || claim.isPending} onClick={() => claim.mutate()}>
          {claim.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("claim.unlock")}
        </Button>
        <p className="text-xs text-muted-foreground">{t("claim.signed", { email: userEmail })}</p>
      </div>
    );
  } else {
    const ready = homeCorrect !== null && (connect !== null || !data.connectable) && (homeCorrect || corrected.trim().length > 4);
    body = (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">{t("claim.confirm")}</h1>
        <div className="space-y-2">
          <p className="font-medium">{t("claim.is_home")}</p>
          <p className="rounded-lg border border-border p-3">{addr.address}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant={homeCorrect === true ? "default" : "outline"} onClick={() => setHomeCorrect(true)}>{t("claim.yes")}</Button>
            <Button variant={homeCorrect === false ? "default" : "outline"} onClick={() => setHomeCorrect(false)}>{t("claim.no")}</Button>
          </div>
          {homeCorrect === false && <Input placeholder={t("claim.correct")} value={corrected} onChange={(e) => setCorrected(e.target.value)} />}
        </div>
        {data.connectable && <div className="space-y-2">
          <p className="font-medium">{t("claim.connect_title", { agent: data.agentName })}</p>
          <p className="text-sm text-muted-foreground">{t("claim.connect_body", { agent: data.agentName })}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant={connect === "accept" ? "default" : "outline"} onClick={() => setConnect("accept")}>{t("claim.connect")}</Button>
            <Button variant={connect === "decline" ? "default" : "outline"} onClick={() => setConnect("decline")}>{t("claim.later")}</Button>
          </div>
        </div>}
        {claim.data && !claim.data.ok && <p className="text-sm text-destructive">{reason(claim.data.reason)}</p>}
        <Button className="h-auto min-h-9 min-w-0 w-full whitespace-normal" disabled={!ready || claim.isPending} onClick={() => claim.mutate()}>
          {claim.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("claim.claim")}
        </Button>
        <p className="text-xs text-muted-foreground">{t("claim.signed", { email: userEmail })}</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="mx-auto min-w-0 w-full max-w-md flex-1 px-4 py-12 text-center [overflow-wrap:anywhere] sm:text-left">
        {body}
        {(authError || claim.isError) && <p role="alert" className="mt-4 text-sm text-destructive">{t("claim.failed")}</p>}
        {userEmail && !addr?.ok && <Button variant="outline" className="mt-4 h-auto whitespace-normal" onClick={switchAccount}>{t("claim.switch")}</Button>}
      </main>
      <SiteFooter />
    </div>
  );
}
