import type { AddressValue } from "@/components/address-autocomplete";

/**
 * The address a visitor entered before they had an account. It only carries
 * the address into signup (and across an email-verification tab); it is never
 * proof of ownership and never triggers a property lookup by itself.
 */
const KEY = "sucasa.pending_home";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export const EMPTY_ADDRESS: AddressValue = { street: "", city: "", state: "", zip: "" };

/** Accepts a pasted "123 Main St, Roswell, GA 30075"; otherwise keeps the text as the street. */
export function parseAddressLine(line: string): AddressValue {
  const m = line.match(/^\s*(.+?),\s*([^,]+?),\s*([A-Za-z]{2})\s*(\d{5})?(?:-\d{4})?\s*$/);
  if (!m) return { ...EMPTY_ADDRESS, street: line.trim() };
  return {
    street: (m[1] ?? "").trim().replace(/[.,\s]+$/, ""),
    city: (m[2] ?? "").trim(),
    state: (m[3] ?? "").toUpperCase(),
    zip: m[4] ?? "",
  };
}

/** Property records need a street plus city and state, or a ZIP. */
export function isCompleteAddress(a: AddressValue): boolean {
  return a.street.trim().length > 2 && (Boolean(a.city.trim() && a.state.trim()) || Boolean(a.zip.trim()));
}

export function formatAddressLine(a: AddressValue): string {
  return [a.street.trim(), a.city.trim(), [a.state.trim(), a.zip.trim()].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
}

export function readPendingHome(now: number = Date.now()): AddressValue | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as
      | (Partial<AddressValue> & { at?: number })
      | null;
    if (!raw || typeof raw.street !== "string" || !raw.street.trim()) return null;
    if (typeof raw.at !== "number" || now - raw.at > MAX_AGE_MS) {
      window.localStorage.removeItem(KEY);
      return null;
    }
    return {
      street: raw.street,
      city: typeof raw.city === "string" ? raw.city : "",
      state: typeof raw.state === "string" ? raw.state : "",
      zip: typeof raw.zip === "string" ? raw.zip : "",
    };
  } catch {
    return null;
  }
}

export function writePendingHome(a: AddressValue) {
  if (typeof window === "undefined") return;
  try {
    if (!a.street.trim()) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify({ ...a, at: Date.now() }));
  } catch {
    /* storage unavailable — signup simply asks for the address */
  }
}

export function clearPendingHome() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}
