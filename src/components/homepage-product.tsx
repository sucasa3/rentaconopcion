import { ArrowRight, Wrench } from "lucide-react";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { SERVICE_CATEGORIES } from "@/lib/mock-data";
import { Link } from "@tanstack/react-router";

export function ProviderHelpVisual() {
  const { t } = useLanguage();
  const categories = SERVICE_CATEGORIES.slice(0, 8);
  const serviceKey = (slug: string, field: "name" | "desc") =>
    `pub.svc.${slug.replace(/-/g, "_")}.${field}` as TranslationKey;
  return (
    <div>
      <div className="mx-auto max-w-3xl text-center">
        <div className="mx-auto flex w-fit max-w-full items-center gap-2 rounded-full border border-status-attention/30 bg-surface-warm px-3 py-2 text-xs font-semibold text-sucasa-navy">
          <Wrench className="h-3.5 w-3.5 shrink-0 text-status-attention" />
          <span className="truncate">{t("pub.home.demo.care_value")}</span>
        </div>
        <ArrowRight className="mx-auto my-3 h-4 w-4 rotate-90 text-sucasa-orange" aria-hidden />
        <p className="text-xs font-semibold uppercase text-status-opportunity">{t("pub.home.help.eyebrow")}</p>
        <h2 className="mt-2 whitespace-pre-line text-[26px] font-semibold leading-[1.15] text-sucasa-navy sm:text-4xl sm:leading-tight">{t("pub.home.help.services_title")}</h2>
        <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">{t("pub.home.help.services_body")}</p>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {categories.map((category) => {
          const Icon = category.icon;
          return (
            <article key={category.slug} className={`group flex min-w-0 flex-col rounded-xl border bg-card p-3.5 shadow-soft transition-shadow hover:shadow-elevated sm:p-4 ${category.slug === "hvac" ? "border-sucasa-orange" : "border-border"}`}>
              <div className="flex items-start justify-between gap-2">
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br ${category.color} text-primary-foreground`}><Icon className="h-4 w-4" /></span>
                {category.slug === "hvac" && <span className="max-w-28 text-right text-[8px] font-semibold leading-tight text-status-opportunity sm:text-[9px]">{t("pub.home.help.next_step")}</span>}
              </div>
              <h3 className="mt-3 line-clamp-2 min-h-8 text-sm font-semibold leading-tight text-sucasa-navy">{t(serviceKey(category.slug, "name"))}</h3>
              <p className="mt-1 line-clamp-2 min-h-8 text-[10px] leading-relaxed text-muted-foreground">{t(serviceKey(category.slug, "desc"))}</p>
              <Link to="/request" search={{ category: category.slug }} className="mt-3 inline-flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {t("pub.services.request")} <ArrowRight className="h-3 w-3" />
              </Link>
            </article>
          );
        })}
      </div>
      <div className="mt-5 text-center">
        <Link to="/services" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {t("pub.home.help.browse_all")} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
        <p className="mx-auto mt-3 max-w-xl text-[10px] leading-relaxed text-muted-foreground">{t("pub.home.help.partner_disclosure")}</p>
      </div>
    </div>
  );
}