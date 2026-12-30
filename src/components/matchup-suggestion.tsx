import { useLanguage } from "@/lib/i18n";
import { matchupActionFor, type MatchupAudience } from "@/lib/matchup-actions";
import type { OpportunityCategory } from "@/lib/opportunities";

export function MatchupSuggestion({
  audience,
  category,
}: {
  audience: MatchupAudience;
  category: OpportunityCategory | null;
}) {
  const { language } = useLanguage();
  if (!category) return null;
  const action = matchupActionFor(audience, category, language === "es" ? "es" : "en");
  return (
    <div className="mt-3 border-l-2 border-primary/40 pl-3">
      <p className="text-xs font-semibold text-primary">{action.label}</p>
      <p className="mt-1 text-sm text-foreground">{action.question}</p>
    </div>
  );
}
