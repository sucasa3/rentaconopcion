import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { useLanguage } from "@/lib/i18n";
import { Loader2, Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { claimHomeowner, getClaimAddress, getClaimPreview } from "@/lib/homeowner-claim.functions";
import { AddressAutocomplete, type AddressValue } from "@/components/address-autocomplete";
import { EMPTY_ADDRESS, isCompleteAddress, parseAddressLine } from "@/lib/pending-home";
import { HOME_INTEL_QUERY_KEY } from "@/hooks/use-home-intel";
import { HomeownerDashboardPreview } from "@/components/homeowner-dashboard-preview";

export const Route = createFileRoute("/claim")({
  validateSearch: z.object({ t: z.string().optional() }),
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

const REASONS: Record<string, string> = {
  expired: "This link has expired. Ask the person who shared it for a new one.",
  replaced: "A newer link was created. Please use the latest link you received.",
  invalid: "This link isn't valid.",
  email_mismatch: "You're signed in with a different email than this invitation. Sign out and use the invited email.",
  already_claimed: "This home record was already claimed by another account.",
  need_address: "Please enter your street address with a city and state, or a ZIP code.",
};

function ClaimPage() {
  const { t: token } = Route.useSearch();
  const navigate = useNavigate();
  const { language } = useLanguage();
  const previewFn = useServerFn(getClaimPreview);
  const claimFn = useServerFn(claimHomeowner);
  const [userEmail, setUserEmail] = useState<string | null | undefined>(undefined);
  const [homeCorrect, setHomeCorrect] = useState<boolean | null>(null);
  const [corrected, setCorrected] = useState("");
  const [connect, setConnect] = useState<"accept" | "decline" | null>(null);
  const [sent, setSent] = useState(false);
  const [home, setHome] = useState<AddressValue>(EMPTY_ADDRESS);
  const [signInEmail, setSignInEmail] = useState("");
  const queryClient = useQueryClient();
  // A full line pasted into the street field is split; otherwise the explicit fields win.
  const typedHome = parseAddressLine(home.street);
  const giftHome = home.city || home.zip || !typedHome.city ? home : typedHome;

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserEmail(data.user?.email ?? null));
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ["claim-preview", token],
    enabled: Boolean(token),
    queryFn: () => previewFn({ data: { token: token! } }),
  });

  const addressFn = useServerFn(getClaimAddress);
  const { data: addr } = useQuery({
    queryKey: ["claim-address", token, userEmail],
    enabled: Boolean(token && userEmail && data?.ok),
    queryFn: () => addressFn({ data: { token: token! } }),
  });

  const claim = useMutation({
    mutationFn: () => claimFn({ data: data?.ok && data.needsAddress
      ? { token: token!, homeCorrect: true, address: giftHome }
      : { token: token!, homeCorrect: homeCorrect!, ...(corrected ? { correctedAddress: corrected } : {}), ...(connect ? { connect } : {}) } }),
    onSuccess: (r) => { if (r.ok) {
      // Home asks for records for the address just saved, never an earlier answer.
      queryClient.removeQueries({ queryKey: HOME_INTEL_QUERY_KEY }); if (r.homeConfirmed) navigate({ to: "/dashboard" }); else navigate({ to: "/home-care", search: { onboarding: "review" } }); } },
  });

  const here = typeof window !== "undefined" ? window.location.href : "";
  const sendLink = async (email: string) => {
    sessionStorage.setItem("sucasa.claim_return", here);
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: here } });
    if (!error) setSent(true);
  };

  const giftPrivacy = (
    <p className="flex min-w-0 items-start gap-2 text-left text-sm text-muted-foreground">
      <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{language === "es"
        ? "Al reclamar tu regalo, no se compartirán tu Perfil del Hogar ni tu dirección con quien te lo envió."
        : "Claiming your gift does not share your Home Profile or home address with the person who sent it."}</span>
    </p>
  );

  let body: React.ReactNode;
  if (!token) body = <p>Open the link that was shared with you.</p>;
  else if (isLoading || userEmail === undefined) body = <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />;
  else if (!data?.ok) body = <p>{REASONS[(data as any)?.reason] ?? REASONS.invalid}</p>;
  else if (!userEmail) {
    body = (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Hi {data.firstName}, claim your Home Record</h1>
        {data.email ? (
          <p className="text-muted-foreground">{data.agentName} prepared a free Home Record for you. Sign in with {data.maskedEmail} to continue.</p>
        ) : (
          <p className="text-muted-foreground">{data.agentName} prepared a free SuCasa Home Record for you. Enter your email to get a sign-in link and continue.</p>
        )}
        {data.needsAddress && giftPrivacy}
        <HomeownerDashboardPreview eager />
        {sent ? <p className="text-sm">Check your email for a sign-in link.</p> : data.email ? (
          <Button className="h-auto min-h-9 min-w-0 w-full whitespace-normal" onClick={() => sendLink(data.email!)}>Email me a sign-in link</Button>
        ) : (
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (/^\S+@\S+\.\S+$/.test(signInEmail.trim())) void sendLink(signInEmail.trim()); }}>
            <Input type="email" autoComplete="email" aria-label="Your email" placeholder="Your email" value={signInEmail} onChange={(e) => setSignInEmail(e.target.value)} />
            <Button type="submit" className="h-auto min-h-9 min-w-0 w-full whitespace-normal">Email me a sign-in link</Button>
          </form>
        )}
        <Button variant="outline" className="h-auto min-h-9 min-w-0 w-full whitespace-normal" onClick={() => { sessionStorage.setItem("sucasa.claim_return", here); lovable.auth.signInWithOAuth("google", { redirect_uri: here }); }}>Continue with Google</Button>
      </div>
    );
  } else if (!addr) body = <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />;
  else if (!addr.ok) body = <p>{REASONS[addr.reason ?? "invalid"] ?? REASONS.invalid}</p>;
  else if (data.needsAddress) {
    const ready = isCompleteAddress(giftHome);
    body = (
      <div className="space-y-6 text-left">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">Hi {data.firstName}, {data.agentName} prepared a free SuCasa Home Record for you</h1>
          <p className="text-muted-foreground">Enter your home address to unlock your Home Record.</p>
        </div>
        <AddressAutocomplete value={home} onChange={setHome} autoFocus />
        {giftPrivacy}
        {claim.data && !claim.data.ok && <p role="alert" className="text-sm text-destructive">{REASONS[claim.data.reason ?? "invalid"] ?? REASONS.invalid}</p>}
        <Button className="h-auto min-h-9 min-w-0 w-full whitespace-normal" disabled={!ready || claim.isPending} onClick={() => claim.mutate()}>
          {claim.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Unlock my Home Record"}
        </Button>
        <p className="text-xs text-muted-foreground">Signed in as {userEmail}</p>
      </div>
    );
  } else {
    const ready = homeCorrect !== null && (connect !== null || !data.connectable) && (homeCorrect || corrected.trim().length > 4);
    body = (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Confirm your home</h1>
        <div className="space-y-2">
          <p className="font-medium">Is this your home?</p>
          <p className="rounded-lg border border-border p-3">{addr.address}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant={homeCorrect === true ? "default" : "outline"} onClick={() => setHomeCorrect(true)}>Yes, that's it</Button>
            <Button variant={homeCorrect === false ? "default" : "outline"} onClick={() => setHomeCorrect(false)}>No, fix it</Button>
          </div>
          {homeCorrect === false && <Input placeholder="Correct address" value={corrected} onChange={(e) => setCorrected(e.target.value)} />}
        </div>
        {data.connectable && <div className="space-y-2">
          <p className="font-medium">Connect with {data.agentName}?</p>
          <p className="text-sm text-muted-foreground">Connecting lets {data.agentName} see your Home Record. Existing connections with other professionals stay as they are.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant={connect === "accept" ? "default" : "outline"} onClick={() => setConnect("accept")}>Connect</Button>
            <Button variant={connect === "decline" ? "default" : "outline"} onClick={() => setConnect("decline")}>Not now</Button>
          </div>
        </div>}
        {claim.data && !claim.data.ok && <p className="text-sm text-destructive">{REASONS[claim.data.reason ?? "invalid"] ?? REASONS.invalid}</p>}
        <Button className="h-auto min-h-9 min-w-0 w-full whitespace-normal" disabled={!ready || claim.isPending} onClick={() => claim.mutate()}>
          {claim.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Claim my Home Record"}
        </Button>
        <p className="text-xs text-muted-foreground">Signed in as {userEmail}</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="mx-auto min-w-0 w-full max-w-md flex-1 px-4 py-12 text-center [overflow-wrap:anywhere] sm:text-left">{body}</main>
      <SiteFooter />
    </div>
  );
}
