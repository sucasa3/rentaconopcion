import type { ReactNode } from "react";
import { MapPin } from "lucide-react";
import type { HomeHeroView } from "@/lib/home-hero-data";
import { useLanguage } from "@/lib/i18n";
import heroPhoto from "@/assets/home-hero-photo.jpg.asset.json";

export type HomeHeroFacts = { beds: number | null; baths: number | null; sqft: number | null };

/**
 * The property photo is the emotional anchor: address and recorded facts sit
 * on a soft gradient, and the score badge (passed in) floats top-right.
 * Nothing is derived or invented here — a missing fact is simply left out.
 */
export function HomeHero({ data, facts, badge }: { data: HomeHeroView; facts?: HomeHeroFacts | null; badge?: ReactNode }) {
  const { t, language } = useLanguage();
  const parts = (data.address ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  const street = parts[0] ?? null;
  const city = parts[1] ?? null;
  const state = parts[2]?.split(/\s+/)[0] ?? null;
  const details = [
    [city, state].filter(Boolean).join(", "),
    facts?.beds != null ? t("dash.hero.beds", { n: facts.beds }) : "",
    facts?.baths != null ? t("dash.hero.baths", { n: facts.baths }) : "",
    facts?.sqft != null ? t("dash.hero.sqft", { n: facts.sqft.toLocaleString(language) }) : "",
  ].filter(Boolean);

  return (
    <section className="relative h-[250px] w-full overflow-hidden rounded-3xl bg-card shadow-elevated min-[430px]:h-[270px] sm:h-[340px] lg:h-[390px]">
      <img
        src={heroPhoto.url}
        alt={data.address ? t("dash.hero.photo_alt", { address: data.address }) : t("dash.hero.your_home")}
        width={1920}
        height={1200}
        fetchPriority="high"
        className="absolute inset-0 h-full w-full object-cover"
      />
      <div className="home-photo-vignette pointer-events-none absolute inset-0" aria-hidden />
      {badge ? <div className="absolute right-3 top-3 sm:right-5 sm:top-5">{badge}</div> : null}
      <div className="absolute inset-x-0 bottom-0 p-4 sm:p-7">
        {!street && (
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase text-primary-foreground/80">
            <MapPin className="h-3.5 w-3.5" /> {t("dash.hero.your_home")}
          </div>
        )}
        <h1 className="max-w-[24ch] text-2xl font-bold leading-[1.1] text-primary-foreground drop-shadow-lg sm:text-4xl lg:text-5xl">
          {street ?? t("dash.hero.add_address")}
        </h1>
        {street ? (
          details.length > 0 && (
            <p className="mt-1 text-sm text-primary-foreground/90 drop-shadow sm:text-base">{details.join(" · ")}</p>
          )
        ) : (
          <p className="mt-1.5 max-w-md text-sm text-primary-foreground/80">{t("dash.hero.add_address_sub")}</p>
        )}
      </div>
    </section>
  );
}
