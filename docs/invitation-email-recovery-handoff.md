# Invitation email recovery

## Observed problem
A real preview invitation sent a login email, but its button opened the published SuCasa continue page, which rejected the target and told the homeowner to use a six-digit code without displaying an input. The email actually contained an eight-digit code. We did not retrieve or consume the real sign-in token. The exact reason that particular target failed validation is not established.

## Changes
- Invitation sign-in offers email code entry immediately after sending. It accepts the full six- to eight-digit code through the existing Supabase verifyOtp API; success reloads the same invitation using the authenticated session. Invalid/expired codes and transport errors remain on the form with a visible error. Resend is disabled for 60 seconds after success.
- Sign-in no longer places a large fictional dashboard before the action. Auth state changes update the invitation.
- The continue page always provides email/code recovery and a sign-in exit, including when a link target is invalid. Valid one-time links still require an explicit button press. Only the configured Supabase HTTPS verification endpoint is accepted; no automatic token consumption or broadened trust of external destinations.
- Signup emails also include the provider-supplied code when available, matching login emails. The live email webhook must be deployed for that template change to take effect.
- Auth email generation recognizes this project's preview--rentaconopcion.lovable.app hostname as well as supported legacy preview forms. Previously this preview host fell back to sucasa.com. This is auth-email-specific and does not alter Stripe host detection.

## Rollout and real-device check
Code is for preview; publishing was not performed. Previously delivered emails and the published email webhook do not change when GitHub syncs preview. To test without relying on the old live email button, return to the ORIGINAL PREVIEW invitation, request a fresh sign-in email, and enter the code directly into that preview form. Do not reuse the expired screenshot code.

After authorized deployment of the email webhook, verify a fresh preview email opens the correct preview continue page, still requires a tap, and returns to the intended invitation. Confirm the auth provider's allowed redirects include the project preview if it still substitutes the live origin. This configuration has not been changed here.

Use new and established accounts you control; check EN/ES, six- and eight-digit input, expired code, resend and iPhone keyboard. Mocks do not prove live email delivery or session persistence on the phone. Sender gift-form initial viewport behavior remains a separate pending issue.
