import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AlertTriangle, ArrowLeft, ChevronRight } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getHomePlanCloud } from "@/lib/home-plan.functions";
import { listInspectionFindings } from "@/lib/inspection.functions";
import { useLanguage, useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";

import { HomeownerShell } from "@/components/homeowner-shell";
import { HomeCarePanel } from "@/components/home-care-panel";
import { HomePlanSection } from "@/components/home-plan-section";
import { PredictedActionsCard } from "@/components/predicted-actions-card";
import { RecommendedProsCard } from "@/components/recommended-pros-card";
import { RecentRequestsCard } from "@/components/recent-requests-card";
import { HomeSystemAccessCard } from "@/components/home-system-access-card";
import { SystemReviewCard } from "@/components/system-review-card";

export const Route = createFileRoute("/_authenticated/home-care")({
  ssr: false,
  // `onboarding` only changes what is shown; it never grants access or counts as activation.
  validateSearch: (search: Record<string, unknown>): { system?: string; onboarding?: "claim" | "review"; open?: "systems"; review?: string } => ({
    ...(typeof search.review === "string" && search.review ? { review: search.review } : {}),
    ...(search.open === "systems" ? { open: "systems" as const } : {}),
    ...(typeof search.system === "string" ? { system: search.system } : {}),
    ...(search.onboarding === "claim" || search.onboarding === "review" ? { onboarding: search.onboarding } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Home care — SuCasa" },
      {
        name: "description",
        content: "Your home's systems, what needs attention now, and who can help.",
      },
      { property: "og:title", content: "Home care — SuCasa" },
      {
        property: "og:description",
        content: "Your home's systems, what needs attention now, and who can help.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: HomeCarePage,
});

/** Collapsible group; its content stays mounted so dialogs and saved state keep working. */
function CareSection({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="rounded-3xl border border-border bg-card shadow-soft">
      <h2>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 text-left text-base font-semibold sm:px-6"
        >
          {title}
          <ChevronRight
            className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`}
          />
        </button>
      </h2>
      <div hidden={!open} className="space-y-6 border-t border-border p-3 sm:p-5">
        {children}
      </div>
    </section>
  );
}

const DISMISS_KEY = "sucasa.claim_onboarding_dismissed";

function HomeCarePage() {
  const t = useT();
  const navigate = useNavigate();
  const { system, onboarding, open, review } = Route.useSearch();
  const { language } = useLanguage();
  const es = language === "es";
  const [showPrompt, setShowPrompt] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [openLog, setOpenLog] = useState(0);
  useEffect(() => {
    const d = localStorage.getItem(DISMISS_KEY) === "1";
    setDismissed(d);
    setShowPrompt(onboarding === "claim" && !d);
  }, [onboarding]);

  const fetchCloud = useServerFn(getHomePlanCloud);
  const { data: cloud } = useQuery({
    queryKey: ["home-plan-cloud"],
    queryFn: () => fetchCloud(undefined),
    staleTime: 60_000,
  });
  const fetchFindings = useServerFn(listInspectionFindings);
  const { data: findings } = useQuery({
    queryKey: ["inspection-findings"],
    queryFn: () => fetchFindings({ data: {} }),
    staleTime: 5 * 60_000,
  });
  const urgentCount = (findings ?? []).filter(
    (f: { urgency?: string | null }) => f.urgency === "immediate" || f.urgency === "12_months",
  ).length;
  const hasPriorities = (cloud?.selectedKeys ?? []).some((key) => !cloud?.state[key]);

  // Maintenance opens by itself only when there are no priorities to lead with, or a link asks for it.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const isOpen = (key: string, fallback: boolean) => toggled[key] ?? fallback;
  const flip = (key: string, fallback: boolean) =>
    setToggled((prev) => ({ ...prev, [key]: !(prev[key] ?? fallback) }));
  const maintenanceDefault = !!system || open === "systems" || onboarding === "claim" || onboarding === "review" || (!!cloud && !hasPriorities);

  const dismiss = () => { localStorage.setItem(DISMISS_KEY, "1"); setDismissed(true); setShowPrompt(false); };
  return (
    <HomeownerShell>
      <main className="px-4 py-6 sm:px-5 sm:py-8">
        <div className="mx-auto max-w-3xl space-y-6">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> {t("common.back_home")}
          </Link>

          {onboarding === "review" && (
            <div role="status" className="rounded-2xl border border-border bg-card p-4 text-sm">
              <p className="font-semibold">{es ? "Recibimos la dirección corregida" : "We received your corrected address"}</p>
              <p className="mt-1 text-muted-foreground">{es ? "La revisaremos antes de conectarla a tu Registro de Hogar. Mientras tanto no se muestra información de la otra dirección." : "We'll review it before linking it to your Home Record. Until then, nothing from the original address is shown."}</p>
            </div>
          )}
          {showPrompt ? (
            <div className="rounded-2xl border border-primary/30 bg-card p-4 shadow-soft">
              <p className="font-semibold">{es ? "Tu primer paso: anota un mantenimiento que ya hiciste" : "Your first step: record maintenance you already did"}</p>
              <p className="mt-1 text-sm text-muted-foreground">{es ? "Elige un sistema (por ejemplo, el aire acondicionado), indica cuándo se hizo y guárdalo. Solo anota trabajos que realmente se completaron." : "Pick a system (for example, heating and cooling), say when the work was done, and save. Only record work that was actually completed."}</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <Button onClick={() => { setOpenLog((n) => n + 1); dismiss(); }}>{es ? "Anotar un mantenimiento" : "Record maintenance"}</Button>
                <Button variant="outline" onClick={() => { dismiss(); navigate({ to: "/dashboard" }); }}>{es ? "Explorar mi casa primero" : "Explore my home first"}</Button>
              </div>
            </div>
          ) : dismissed && onboarding === "claim" ? (
            <button className="text-sm font-medium text-primary underline-offset-4 hover:underline" onClick={() => setOpenLog((n) => n + 1)}>
              {es ? "Anotar un mantenimiento que ya hice" : "Record maintenance I already did"}
            </button>
          ) : null}

          <Button asChild variant="outline">
            <Link to="/home-care" search={{ review: "all" }}>{t("care.review_systems")}</Link>
          </Button>

          {review && (
            <SystemReviewCard key={review} start={review} onClose={() => navigate({ to: "/home-care", search: {} })} />
          )}

          <HomePlanSection mode="priorities" />

          {urgentCount > 0 && (
            <div role="status" className="flex items-start gap-3 rounded-2xl border border-destructive/40 bg-card p-4 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div className="min-w-0">
                <p className="font-semibold">
                  {t(urgentCount === 1 ? "care.urgent.one" : "care.urgent.many", { count: urgentCount })}
                </p>
                <Link to="/documents" className="mt-1 inline-block font-medium text-primary underline-offset-4 hover:underline">
                  {t("care.connect.label")}
                </Link>
              </div>
            </div>
          )}

          <CareSection
            title={t("care.section.maintenance")}
            open={isOpen("maintenance", maintenanceDefault)}
            onToggle={() => flip("maintenance", maintenanceDefault)}
          >
            <HomeCarePanel
              openLogRequest={openLog}
              focusSystem={system}
              onGoToDocuments={() => navigate({ to: "/documents" })}
            />
            <HomePlanSection />
            <PredictedActionsCard />
          </CareSection>
          <CareSection
            title={t("care.section.systems")}
            open={isOpen("systems", false)}
            onToggle={() => flip("systems", false)}
          >
            <HomeSystemAccessCard part="details" />
          </CareSection>
          <CareSection
            title={t("care.section.history")}
            open={isOpen("history", false)}
            onToggle={() => flip("history", false)}
          >
            <HomeSystemAccessCard part="history" />
          </CareSection>
          <RecommendedProsCard />
          <RecentRequestsCard />
        </div>
      </main>
    </HomeownerShell>
  );
}
