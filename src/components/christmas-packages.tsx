import { useState } from "react";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useSearch } from "@tanstack/react-router";
import { Check, Lock, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/lib/i18n";
import { getChristmasPackages, startPackageCheckout } from "@/lib/christmas-package.functions";
import {
  PACKAGE_CONTACT_EMAIL, formatMoney, officeTypesFor, packageCopy, packageFeatures,
  type PackageAudience, type PackageOfficeType, type PublicPackage,
} from "@/lib/christmas-package";

export const christmasPackagesQuery = queryOptions({
  queryKey: ["christmas-packages"],
  queryFn: () => getChristmasPackages(),
  staleTime: 5 * 60 * 1000,
});

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function CheckoutDialog({ pkg, audience, onClose }: { pkg: PublicPackage; audience: PackageAudience; onClose: () => void }) {
  const { language } = useLanguage();
  const t = packageCopy(language);
  const start = useServerFn(startPackageCheckout);
  const types = officeTypesFor(audience);
  const [form, setForm] = useState({ name: "", email: "", office: "", officeType: (types.length === 1 ? types[0] : "") as PackageOfficeType | "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (form.name.trim().length < 2 || !EMAIL.test(form.email.trim()) || form.office.trim().length < 2 || !form.officeType) {
      setError(t.form.invalid);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const out = await start({
        data: {
          packageKey: pkg.key, audience, buyerName: form.name, buyerEmail: form.email, officeName: form.office, language,
          ...(form.officeType === "title" || form.officeType === "attorney" ? { officeType: form.officeType } : {}),
        },
      });
      if (out.ok) { window.location.assign(out.url); return; }
      setError(out.reason === "ended" ? t.ended : out.reason === "office_type" ? t.form.invalid : t.form.failed);
    } catch {
      setError(t.form.failed);
    }
    setBusy(false);
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-left">{t.form.title(pkg.name, formatMoney(pkg.priceCents))}</DialogTitle>
          <DialogDescription className="text-left">{t.term}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="pkg-name">{t.form.name}</Label>
            <Input id="pkg-name" autoComplete="name" className="h-11 text-base" maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pkg-email">{t.form.email}</Label>
            <Input id="pkg-email" type="email" inputMode="email" autoComplete="email" className="h-11 text-base" maxLength={200} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pkg-office">{t.form.office[audience]}</Label>
            <Input id="pkg-office" autoComplete="organization" className="h-11 text-base" maxLength={160} value={form.office} onChange={(e) => setForm({ ...form, office: e.target.value })} />
          </div>
          {types.length > 1 ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t.form.officeType}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {types.map((type) => (
                  <label key={type} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${form.officeType === type ? "border-sucasa-navy bg-sucasa-navy/5" : "border-border"}`}>
                    <input type="radio" name="pkg-office-type" className="accent-sucasa-navy" checked={form.officeType === type} onChange={() => setForm({ ...form, officeType: type })} />
                    {t.form.types[type]}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" size="lg" disabled={busy} className="h-auto min-h-12 w-full whitespace-normal bg-sucasa-navy py-3 text-base text-primary-foreground hover:bg-sucasa-navy/90">
            <Lock aria-hidden /> {busy ? t.form.working : t.form.submit}
          </Button>
          <p className="text-xs leading-relaxed text-muted-foreground">{t.form.secure}</p>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "Choose your Christmas gift package": the same three cards on both offer pages, worded for the page's audience. */
export function ChristmasPackages({ audience, ended }: { audience: PackageAudience; ended: boolean | null }) {
  const { language } = useLanguage();
  const t = packageCopy(language);
  const { data: packages } = useSuspenseQuery(christmasPackagesQuery);
  const search = useSearch({ strict: false }) as { checkout?: string };
  const [chosen, setChosen] = useState<PublicPackage | null>(null);
  const middle = packages.length === 3 ? packages[1]?.key : undefined;

  return (
    <div className="w-full">
      {search.checkout === "cancelled" ? (
        <p role="status" className="mx-auto mb-8 max-w-2xl rounded-2xl border border-sucasa-orange/40 bg-sucasa-orange/10 px-5 py-4 text-left text-base leading-relaxed text-offer-ink">{t.cancelled}</p>
      ) : null}
      {packages.length === 0 ? (
        <p className="mx-auto max-w-xl text-base leading-relaxed text-offer-body">{t.unavailable}</p>
      ) : (
        <ul className="grid gap-5 text-left md:grid-cols-3">
          {packages.map((p) => (
            <li key={p.key} className={`flex min-w-0 flex-col rounded-3xl border bg-offer-ivory p-6 sm:p-7 ${p.key === middle ? "border-sucasa-orange" : "border-offer-line"}`}>
              <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-sucasa-orange">{p.name}</h3>
              <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
                <span className="font-offer-serif text-5xl font-semibold leading-none text-offer-ink">{formatMoney(p.priceCents)}</span>
                <span className="text-base text-offer-body">{t.paidOnce}</span>
              </p>
              <ul className="mt-6 flex-1 space-y-3 border-t border-offer-line pt-5">
                {packageFeatures(p, audience, language).map((f) => (
                  <li key={f} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5 text-base leading-snug text-offer-body">
                    <Check aria-hidden className="mt-0.5 h-4 w-4 text-sucasa-orange" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-6 text-sm font-medium text-offer-ink">{t.term}</p>
              <Button size="lg" disabled={ended !== false} onClick={() => setChosen(p)} className="mt-4 h-auto min-h-12 w-full whitespace-normal bg-sucasa-navy px-6 py-3 text-base text-primary-foreground hover:bg-sucasa-navy/90">
                {t.choose}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="mx-auto mt-8 max-w-2xl text-base leading-relaxed text-offer-body">{t.explain}</p>
      <p className="mt-8 text-base text-offer-body">
        {t.question}{" "}
        <a href={`mailto:${PACKAGE_CONTACT_EMAIL}`} className="inline-flex items-center gap-1.5 font-semibold text-offer-ink underline underline-offset-4">
          <Mail aria-hidden className="h-4 w-4" /> {t.emailNeil}
        </a>
      </p>
      {chosen ? <CheckoutDialog pkg={chosen} audience={audience} onClose={() => setChosen(null)} /> : null}
    </div>
  );
}
