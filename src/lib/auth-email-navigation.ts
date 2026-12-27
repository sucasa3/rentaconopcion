/** Keep auth mail on this project's preview, without accepting arbitrary redirect origins. */
export function authContinueUrl(url: string, language: 'en' | 'es', siteUrl = 'https://sucasa.com'): string {
  let base = siteUrl;
  try {
    const back = new URL(new URL(url).searchParams.get('redirect_to') ?? '');
    const h = back.hostname.toLowerCase();
    const preview = h === 'preview--rentaconopcion.lovable.app'
      || (h.startsWith('id-preview--') && h.endsWith('.lovable.app'))
      || /^project--[^.]+-dev\.lovable\.app$/.test(h);
    if (back.protocol === 'https:' && !back.port && !back.username && !back.password && preview) base = back.origin;
  } catch { /* malformed target still gets the safe recovery screen */ }
  return `${base}/auth/continue?lang=${language}&to=${encodeURIComponent(url)}`;
}

export function safeAuthVerifyTarget(to: unknown, supabaseUrl: string): string | null {
  if (typeof to !== 'string') return null;
  try {
    const u = new URL(to);
    const expected = new URL(supabaseUrl);
    return u.protocol === 'https:' && u.origin === expected.origin && !u.username && !u.password
      && u.pathname === '/auth/v1/verify' ? u.toString() : null;
  } catch { return null; }
}

/** Browser storage is a navigation hint, never a source of identity or permission. */
export function claimReturnPath(value: string | null, origin: string): string {
  try {
    const u = new URL(value ?? '', origin);
    return u.origin === origin && u.pathname === '/claim' && u.searchParams.has('t') ? u.pathname + u.search : '/dashboard';
  } catch { return '/dashboard'; }
}

/** An email opened in a new tab has no sessionStorage from the invitation tab. */
export function emailClaimReturnPath(to: unknown, supabaseUrl: string, origin: string, stored: string | null): string {
  const verifiedTarget = safeAuthVerifyTarget(to, supabaseUrl);
  if (verifiedTarget) {
    const back = claimReturnPath(new URL(verifiedTarget).searchParams.get('redirect_to'), origin);
    if (back !== '/dashboard') return back;
  }
  return claimReturnPath(stored, origin);
}
