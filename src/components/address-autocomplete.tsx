import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { searchAddresses, type AddressSuggestion } from "@/lib/geocode.functions";
import { Check, Loader2, MapPin, Search } from "lucide-react";
import { useLanguage } from "@/lib/i18n";

export type AddressValue = {
  street: string;
  city: string;
  state: string;
  zip: string;
};

const inputCls =
  "min-w-0 w-full max-w-full rounded-xl border border-border bg-background px-3 py-2 text-base sm:text-sm outline-none focus:border-primary";

/** Small OpenStreetMap embed used to visually confirm the matched location. */
export function AddressMapPreview({
  lat,
  lon,
  label,
}: {
  lat: number;
  lon: number;
  label?: string;
}) {
  const { t: tr } = useLanguage();
  const d = 0.0032;
  const bbox = [lon - d, lat - d / 1.6, lon + d, lat + d / 1.6].join("%2C");
  return (
    <div className="min-w-0 w-full max-w-full overflow-hidden rounded-2xl border border-border">
      <iframe
        title={label ? tr("addr.map", { address: label }) : tr("addr.map_selected")}
        src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat}%2C${lon}`}
        className="block h-44 w-full max-w-full border-0"
        loading="lazy"
      />
    </div>
  );
}

/**
 * Street input with US address autocomplete + map verification. City / state /
 * ZIP stay editable — selecting a suggestion just fills them in for you.
 */
export function AddressAutocomplete({
  value,
  onChange,
  onVerifiedChange,
  autoFocus,
  compact,
  placeholder,
  inputId,
}: {
  value: AddressValue;
  onChange: (next: AddressValue) => void;
  onVerifiedChange?: (verified: AddressSuggestion | null) => void;
  autoFocus?: boolean;
  /** One field with suggestions only (homepage); the picked city, state and ZIP show in the same line. */
  compact?: boolean;
  placeholder?: string;
  inputId?: string;
}) {
  const { t: tr } = useLanguage();
  const lookup = useServerFn(searchAddresses);
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verified, setVerified] = useState<AddressSuggestion | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // Debounced lookup on the full line the user has typed so far.
  useEffect(() => {
    const q = [value.street, value.city, [value.state, value.zip].filter(Boolean).join(" ")]
      .filter((p) => p && p.trim())
      .join(", ")
      .trim();
    if (verified && verified.street === value.street) return;
    // A picked or carried-over address in the single field is already complete: no lookup.
    if (compact && (value.city || value.zip)) return;
    if (q.replace(/\s/g, "").length < 6) {
      setSuggestions([]);
      return;
    }
    let alive = true;
    const t = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await lookup({ data: { query: q } });
        if (!alive) return;
        setSuggestions(res.suggestions);
        setError(res.error ?? (res.suggestions.length === 0 ? tr("addr.no_match") : null));
        setOpen(true);
      } catch {
        if (alive) setError(tr("addr.unavailable"));
      } finally {
        if (alive) setLoading(false);
      }
    }, 500);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [value.street, value.city, value.state, value.zip, verified, lookup, compact, tr]);

  // Close the dropdown on outside click.
  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function setVerifiedAddress(s: AddressSuggestion | null) {
    setVerified(s);
    onVerifiedChange?.(s);
  }

  function pick(s: AddressSuggestion) {
    onChange({ street: s.street, city: s.city, state: s.state, zip: s.zip });
    setVerifiedAddress(s);
    setOpen(false);
    setSuggestions([]);
    setError(null);
  }

  if (compact) {
    const line = [value.street, value.city, [value.state, value.zip].filter(Boolean).join(" ")]
      .filter((part) => part && part.trim())
      .join(", ");
    return (
      <div ref={boxRef} className="relative min-w-0 text-left">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            id={inputId}
            className="h-12 w-full rounded-full border border-border bg-background pl-11 pr-10 text-base text-foreground outline-hidden transition focus:border-primary focus:ring-2 focus:ring-primary/20"
            placeholder={placeholder}
            aria-label={placeholder}
            autoComplete="street-address"
            enterKeyHint="go"
            value={value.city || value.zip ? line : value.street}
            onChange={(e) => {
              setVerifiedAddress(null);
              onChange({ street: e.target.value, city: "", state: "", zip: "" });
            }}
            onFocus={() => suggestions.length > 0 && setOpen(true)}
          />
          {loading && <Loader2 className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
          {!loading && verified && <Check className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-growth" />}
        </div>
        {open && suggestions.length > 0 && (
          <ul className="absolute z-30 mt-1 w-full overflow-hidden rounded-2xl border border-border bg-card shadow-lg">
            {suggestions.map((s) => (
              <li key={s.label}>
                <button type="button" onClick={() => pick(s)} className="flex w-full items-start gap-2 px-3 py-2.5 text-left text-sm text-foreground hover:bg-secondary">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{s.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {error && !verified ? <p className="mt-1.5 px-4 text-xs text-muted-foreground">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="min-w-0 w-full max-w-full space-y-2">
      <div ref={boxRef} className="relative">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            className={`${inputCls} pl-9 pr-9`}
            placeholder={tr("addr.street")} aria-label={tr("addr.street")}
            autoComplete="street-address"
            autoFocus={autoFocus}
            value={value.street}
            onChange={(e) => {
              setVerifiedAddress(null);
              onChange({ ...value, street: e.target.value });
            }}
            onFocus={() => suggestions.length > 0 && setOpen(true)}
          />
          {loading && (
            <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
          )}
          {!loading && verified && (
            <Check className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-growth" />
          )}
        </div>

        {open && suggestions.length > 0 && (
          <ul className="absolute z-30 mt-1 w-full overflow-hidden rounded-2xl border border-border bg-card shadow-lg">
            {suggestions.map((s) => (
              <li key={s.label}>
                <button
                  type="button"
                  onClick={() => pick(s)}
                  className="flex w-full items-start gap-2 px-3 py-2.5 text-left text-sm hover:bg-secondary"
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{s.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 sm:grid-cols-[minmax(0,1fr)_4.5rem_6.5rem]">
        <input
          className={`${inputCls} col-span-2 sm:col-span-1`}
          placeholder={tr("addr.city")} aria-label={tr("addr.city")}
          autoComplete="address-level2"
          value={value.city}
          onChange={(e) => {
            setVerifiedAddress(null);
            onChange({ ...value, city: e.target.value });
          }}
        />
        <input
          className={inputCls}
          placeholder={tr("addr.state")} aria-label={tr("addr.state")}
          maxLength={2}
          autoComplete="address-level1"
          value={value.state}
          onChange={(e) => {
            setVerifiedAddress(null);
            onChange({ ...value, state: e.target.value.toUpperCase() });
          }}
        />
        <input
          className={inputCls}
          placeholder={tr("addr.zip")} aria-label={tr("addr.zip")}
          inputMode="numeric"
          maxLength={10}
          autoComplete="postal-code"
          value={value.zip}
          onChange={(e) => {
            setVerifiedAddress(null);
            onChange({ ...value, zip: e.target.value });
          }}
        />
      </div>

      {verified ? (
        <div className="min-w-0 w-full max-w-full space-y-2">
          <p className="flex min-w-0 items-start gap-1.5 text-xs font-medium text-growth">
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{tr("addr.verified", { address: verified.label })}</span>
          </p>
          {verified.lat != null && verified.lon != null && (
            <AddressMapPreview lat={verified.lat} lon={verified.lon} label={verified.label} />
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {error ?? tr("addr.hint")}
        </p>
      )}
    </div>
  );
}
