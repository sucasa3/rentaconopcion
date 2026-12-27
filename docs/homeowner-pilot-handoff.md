# Homeowner pilot handoff

## What changed

- Email-code recovery finds the invitation in the validated email link, even in a new tab. Blocked session storage cannot prevent requesting a sign-in email.
- Home intelligence and its refresh errors are translated in English and Spanish. County-derived estimates are distinguished from the raw county value; one year uses singular Spanish.
- The compact system review ends with “Your Home Profile is ready.” and points to Home without another question or model call.
- Financial changes use one owner-scoped database transaction. Confirming paid off clears conflicting loan answers together; entering debt replaces the paid-off answer together. A failure rolls everything back.

## Rollout status

The exact migration was applied on December 27, 2026 by the Lovable migration workflow (commit `1f5d123e`). Its applied journal timestamp is `1798415709806`; preserve that entry and its generated snapshot. Read-only verification found SECURITY INVOKER, authenticated execution permitted, PUBLIC/anon execution denied, and existing rows unchanged. The database also grants service_role execution by default; the function still requires auth.uid() and does not elevate table access. The function was not invoked against a real homeowner during this verification.

## Rollout order

1. Apply the exact additive migration `drizzle/migrations/0067_atomic_homeowner_financial_facts.sql` through the project migration workflow before deploying the new caller. It creates a SECURITY INVOKER RPC and grants authenticated execution; it does not update existing homeowner rows.
2. Verify the function signature, grants, and existing owner RLS. Merge the application change and confirm preview sync.
3. Run the real-device checklist below. Publishing is a separate decision: GitHub sync is not a production deployment. Existing published code continues using its old save path until published. Previously sent email links are not rewritten.

The new caller fails closed if the RPC is unavailable; there is no multi-request fallback. The transaction locks the owner profile before deriving the property key. Existing direct table access remains compatible with the older published app. This migration does not repair historical contradictory answers.

## Evidence collected

- 102 focused tests across nine files: navigation, atomic RPC arguments, finances, illustration, AI facts, first run, system review, unknowns, maintenance.
- Exact migration executed in isolated PostgreSQL via PGlite: paid-off/debt replacement, zero and false, field removal, invalid input, injected cleanup failure rollback, owner isolation, new property key, anonymous rejection.
- 16 mocked browser cases: 390px and 430px, English and Spanish, paid off / unknown debt / known debt / own value; no horizontal overflow or page errors. Refresh failure recovers its button and shows a translated error.
- TypeScript and production build checked locally. No customer writes, invitations, or paid property lookups were used for these tests.

The isolated database test is `scripts/check-homeowner-financial-transaction.cjs`; install PGlite outside the app and set SUCASA_PGLITE_MODULE to its module path to run it. No application dependency was added. Separate concurrent database connections were not exercised.

## Five-person pilot

Neil recruits two agents, two lenders, and one homeowner. Professionals first try their own Home Profile as homeowners; do not automatically provision a professional workspace or share home details. Use English and Spanish across the group. Send no campaign until the activation checks pass.

For each participant, record language, phone/browser, new or established account, activation success, time to Home, and their answer to: “What did you learn, and what would you do next?” Never record login codes or full authentication links.

1. Open a fresh gift link on a phone. Check the sender form before focusing a field, then recipient sign-in and address fields with keyboard open and closed. All controls must fit without sideways scrolling.
2. Request an email to an account the tester controls. Open the new email in the mail app and finish sign-in. Separately test code recovery in a fresh tab; it must return to the intended gift. Expired or invalid links need a usable retry path. Do not reuse someone else’s session or code.
3. For an established account, acknowledge the saved home explicitly. Use another account must not replace the existing address or its history. For a new account, verify the entered home is the one that opens.
4. Choose one goal; answer or skip the optional four-system review. “I don’t know” is remembered, not counted as a confirmed age or maintenance. Reload and check the saved answers.
5. Home should show one useful next action. Known system information may support a preliminary Home Score; missing maintenance stays “No history yet,” never a fabricated percentage.
6. Check Home, Value, figure review, and AI use the same money facts. Confirmed paid off with value $608,817 yields debt $0, equity $608,817, and illustrative borrowing $487,054 before costs—not an approval. Unknown debt remains unknown. Change a disposable test account from debt to paid off and back, then reload.
7. Ask each tester whether they understood the result without coaching and would gift it to a client. Note the exact confusing screen rather than adding more onboarding questions.

Stop rollout on wrong-account/home routing, a sign-in dead end, lost/conflicting saves, private-data exposure, or a clipped primary button. Aim for arrival at useful Home information within two minutes; measure this rather than claim it has been achieved.

## Known limits and separate follow-ups

Real email delivery/return, iPhone keyboard/initial sender-form shift, and end-to-end saved-account navigation still need physical-device verification. Mocked layouts do not prove these work. Some older Care titles and address-editor copy remain outside this translation pass. Service history is still account-scoped: property scoping requires a separate migration before multi-home or address-change support can be considered complete. Six pre-existing valuation fixture/source-contract failures and database suites requiring a full PostgreSQL service remain separate audit items; focused passing tests do not mean the entire system is cleared.
