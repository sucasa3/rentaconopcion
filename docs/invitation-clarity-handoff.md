# Invitation activation follow-up

Based on PR #7 mobile layout fix. Preview only; do not publish automatically.

## Changes
- All invitation form copy (including errors and account controls), shared address fields, verification text and map accessibility title use typed English/Spanish dictionaries.
- `/claim` now offers the existing email sign-in link only. This removes the Lovable Google consent step from invitation activation. Other Google sign-in entry points remain unchanged; this does not provision a SuCasa-owned Google OAuth client or change email sender configuration.
- Verified gift recipients with a home already on their account see the saved address before activation, with Continue with this home / Use another account. No new-address form is shown for these accounts. The server requires acknowledgement of its current saved address before claiming, including reopens; stale and old clients are rejected without consuming the invitation. Existing homes are never rewritten. This is not multi-home support or a move-home feature.
- Email delivery errors, claim errors and sign-out failures are visible. Switching accounts signs out this browser, clears query cache and reloads the same invitation.

## Validation
TypeScript, production build, invitation rule tests and temporary React interaction checks run locally with mocked authentication/database operations. Mobile fixtures use the real page, address component and dictionaries with mocked backend/map network. No real accounts, emails, property lookups or database writes are needed for these checks.

## Live preview checklist
1. At 390px and 430px in EN/ES, test long address suggestions, selection and each focused input. No clipping; ZIP, map and primary action fit.
2. Use a new email you control to receive the email link, return to this invitation, enter an address, and reach the new home. Check actual email delivery and iPhone keyboard behavior; these cannot be proved by local mocks.
3. Use an established account: its saved home appears before any address entry. Continue only after confirming; verify its home/history are unchanged. Use another account must return to sign-in for the same invitation. An email-specific invitation still requires that invited email; switching does not bypass recipient verification.
4. Test a phone-only gift with another verified account, an email mismatch and a reopened gift. Check errors without consuming unrelated invitations.

No schema, dependencies, provider configuration, scoring or financial logic changed. Main sync updates preview only. No live delivery or production end-to-end sign-in was performed during development.
