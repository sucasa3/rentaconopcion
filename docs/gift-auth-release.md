# Gift authentication release check

No Supabase change is included. Obtain approval before editing live configuration.
Record the previous settings privately for rollback. Never paste a complete link,
OTP, signed invitation, session or recipient address into a ticket or logs.

## Trace a reported redirect

1. Compare only the origins and paths of the invitation, the authentication
   email button, the decoded nested redirect_to and the final landing page.
   Inspect the email locally without opening or consuming a verification URL.
2. A preview /auth/continue button means the wrong origin was selected before
   verification. Compare the requested emailRedirectTo with the redirect_to
   supplied to the email hook. A bare Site URL in place of /claim indicates
   that the intended destination was lost upstream. Check the allowlist.
3. A production button followed by a preview landing after verification points
   to the verification redirect, a legacy email, or a hosting redirect. Check
   the deployed revision and domain rules. A direct provider verification
   button indicates that the scanner-safe email handler may have been bypassed.
4. A missing or untrusted destination now produces a code-only message.
   Keep the original invitation tab open and enter the code there. If the
   invitation itself expired, request a replacement from the sender.

## Approval checklist

- Verify the live project's Authentication URL Configuration. Site URL should
  be https://sucasa.com. Confirm that https://sucasa.com/claim with the
  signed t and lang query parameters survives redirect validation, and that
  https://sucasa.com/auth is allowed. Preserve required unrelated callbacks.
- Allow preview callbacks only on the exact approved project hosts and paths.
  Do not allow all Lovable tenants. Check both production and preview with the
  actual provider's query matching rules before removing any current entry.
- Check SITE_URL and PUBLIC_SITE_URL for stale preview overrides. Confirm the
  active signup and magic-link send hook uses the intended deployment of
  /lovable/email/auth/webhook, receiving the provider verification URL and
  complete code. Check any active fallback templates for hardcoded preview
  hosts or SiteURL in place of the requested redirect.
- After authorization and deployment, test fresh invitations for a new user
  and an existing homeowner in English and Spanish. Confirm the email opens
  /auth/continue on the same host, that merely opening it does not sign in,
  and that each verification method returns to the same gift in a new tab.
  Check expired codes, resend, wrong-account refusal, and acknowledgment of
  an existing address. Stop before any operation that could incur lookup costs.
