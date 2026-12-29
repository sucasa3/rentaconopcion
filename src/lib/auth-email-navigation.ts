import { isProjectPreviewOrigin } from "./invite-origin";
import { PLATFORM_BASE_URL } from "./site-urls";

type Lang = "en" | "es";

export function claimRedirect(origin: string, token: string, lang: Lang) {
  const base = isProjectPreviewOrigin(origin) ? origin : PLATFORM_BASE_URL;
  return base + "/claim?" + new URLSearchParams({ t: token, lang });
}

function destination(url: string) {
  try {
    const params = new URL(url).searchParams;
    if (params.getAll("redirect_to").length !== 1) return null;
    const back = new URL(params.get("redirect_to")!);
    if (
      back.username ||
      back.password ||
      back.hash ||
      (back.origin !== PLATFORM_BASE_URL && !isProjectPreviewOrigin(back.origin))
    )
      return null;
    return back;
  } catch {
    return null;
  }
}

export function claimLanguage(url: string): Lang | null {
  const back = destination(url);
  const lang = back?.searchParams.get("lang");
  return back?.pathname === "/claim" && (lang === "es" || lang === "en") ? lang : null;
}

export function hasAuthDestination(url: string) {
  const back = destination(url);
  return (
    !!back &&
    back.pathname !== "/" &&
    (back.pathname !== "/claim" || claimReturnPath(back.href, back.origin) !== "/dashboard")
  );
}

export function authContinueUrl(url: string, language: Lang) {
  const back = destination(url);
  const base = back?.origin ?? PLATFORM_BASE_URL;
  // Never pass an auth credential along to an unrecognized redirect.
  const query = new URLSearchParams({ lang: claimLanguage(url) ?? language });
  if (back) query.set("to", url);
  return base + "/auth/continue?" + query;
}

export function safeAuthVerifyTarget(to: unknown, supabaseUrl: string): string | null {
  if (typeof to !== "string") return null;
  try {
    const u = new URL(to);
    const expected = new URL(supabaseUrl);
    return u.protocol === "https:" &&
      u.origin === expected.origin &&
      !u.username &&
      !u.password &&
      !u.hash &&
      u.pathname === "/auth/v1/verify" &&
      ["token", "type", "redirect_to"].every(
        (k) => u.searchParams.getAll(k).length === 1 && u.searchParams.get(k),
      ) &&
      destination(to)
      ? u.toString()
      : null;
  } catch {
    return null;
  }
}

/** Browser storage is a navigation hint, never a source of identity or permission. */
export function claimReturnPath(value: string | null, origin: string): string {
  try {
    const u = new URL(value ?? "", origin);
    const token = u.searchParams.get("t");
    if (
      u.origin !== origin ||
      u.username ||
      u.password ||
      u.pathname !== "/claim" ||
      !token ||
      token.length > 2000 ||
      u.searchParams.getAll("t").length !== 1
    )
      return "/dashboard";
    const query = new URLSearchParams({ t: token });
    const lang = u.searchParams.get("lang");
    if (lang === "es" || lang === "en") query.set("lang", lang);
    return "/claim?" + query;
  } catch {
    return "/dashboard";
  }
}

// A valid provider URL alone does not authorize a cross-environment return.
export function emailAuthAction(to: unknown, service: string, origin: string) {
  const target = safeAuthVerifyTarget(to, service);
  if (!target || !hasAuthDestination(target)) return null;
  const back = destination(target);
  if (!back || back.origin !== origin) return null;
  const params = new URL(target).searchParams;
  const type = params.get("type");
  if (type !== "signup" && type !== "magiclink" && type !== "email") return null;
  if (back.pathname !== "/claim") return { kind: "other", target } as const;
  const path = claimReturnPath(back.href, origin);
  if (path === "/dashboard") return null;
  return {
    kind: "claim",
    path,
    token: back.searchParams.get("t")!,
    otp: { type, token_hash: params.get("token")! },
  } as const;
}

export function emailClaimReturnPath(
  to: unknown,
  service: string,
  origin: string,
  stored: string | null,
) {
  const action = emailAuthAction(to, service, origin);
  if (action?.kind === "claim") return action.path;
  return action || safeAuthVerifyTarget(to, service)
    ? "/dashboard"
    : claimReturnPath(stored, origin);
}
