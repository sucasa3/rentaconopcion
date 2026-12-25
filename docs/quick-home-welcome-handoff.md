# Quick homeowner welcome

Replace the long first-run presentation with a short, deterministic SuCasa AI dialog: address and one goal, an optional check of up to four primary systems, then Home. English and Spanish are included. Existing goal editing remains multi-select and existing priorities survive a replay.

The check reuses versioned system saves. Permit years require explicit confirmation; “I don't know” remains property/system-scoped unknown data, never a maintenance event. “Later” saves nothing. A failed save stays on the question. Review completion no longer claims all ages are confirmed. When all four ages remain unknown after review, the Home badge acknowledges the completed review without inventing a score.

No database migration, provider purchase, model call, email, or production deployment is part of this change. The numerical scoring formula, financial calculations, and existing account-scoped storage of saved system years are unchanged.

## Validation

- Production `npm run build` passed.
- `npx tsc --noEmit` passed.
- 38 focused repository tests passed: system-review, first-run, homeowner-goals, maintenance-health.
- Nine additional temporary DOM interaction checks passed with mocked storage: skip, goal selection, compact review completion, failed save, returning user, Spanish, four unknown answers, permit confirmation, and version conflict. These checks do not prove live database persistence.
- The repository's existing npm lockfile is stale; `npm ci` fails before building. Local dependencies were installed with `npm install --no-package-lock --no-save`; neither dependency manifest nor lockfile was changed.

## Lovable preview handoff

Use this PR's code; do not rebuild the feature from a prompt. Merge only when approved, then verify the synced commit in preview. Do not publish automatically.

Check at 390px and 430px, in English and Spanish:

1. New invited homeowner: compact goal choices, no large property facts or long summary. Edit address opens Account. Skip reaches Home.
2. Choose a goal: one optional check invitation. Skip persists the goal and reaches Home.
3. Accept: no more than roof, HVAC, water heater and electrical. No redirect to Care. Confirm a permit year only if it matches installation.
4. “I don't know” for all four: no false confirmation, no maintenance log or artificial score; reload retains the answers. The system tiles remain unknown.
5. Save a known year: confirmation updates Home; verify after reload. Test a save conflict/failure and retry.
6. Returning homeowner: no automatic replay. “Edit my goals” preserves prior selections and does not change saved priorities.

Known separate issues: the reported valuation regression, account-scoped saved system years when a homeowner changes address, and existing English titles in saved Care plan items are not fixed by this PR.
