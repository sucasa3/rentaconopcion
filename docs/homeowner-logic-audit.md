# Homeowner financial consistency and logic audit

## Scope and limits
Code review and offline regression checks of the homeowner financial snapshot, Value panel, assistant financial context, value/debt resolution, Home recommendations, maintenance ring, system confirmations, inspection urgency, document completeness, and relevant persistence boundaries. Full repository tests were also attempted. This is not a production database audit, an appraisal, a lender eligibility assessment, or a claim that every SuCasa feature has been verified. No provider purchases, live account writes, model calls, emails, or publishing were performed.

## Corrected in this change
- **Paid-off cash-out blank:** a separate display-only borrowing illustration uses max(0, 80% × displayed value − property debt). $608,817 with confirmed zero debt produces $487,054 before costs. Only known/paid-off financial states can produce a number. It does not populate the existing actionable lending-offer field or relax professional eligibility gates.
- **Incorrect source labels:** the Value panel now uses `HomeownerMoney`, the same figures used on Home and by SuCasa AI. Confirmed zero debt is attributed to the homeowner, not to a public-record search. Homeowner estimates, assessor values, sale-derived values, and mortgage-derived values have distinct descriptions. The percentage references the displayed value rather than calling every non-AVM figure assessed value.
- **Missing versus zero:** no loan found stays conditional; unknown debt does not become zero. A real zero borrowing illustration remains $0. A missing value and a missing debt produce different explanations.
- **Stale refi claims:** a paid-off or zero-debt home has no active mortgage rate. Old public-record refinance signals are suppressed when homeowner overrides change the figures on which they were based. They are not replaced with an invented lending recommendation.
- **Contradictory clarification:** a homeowner's explicit “not paid off” answer no longer leads to conditional full equity or another paid-off confirmation prompt. The next question requests the balance.
- **AI consistency:** assistant context receives the same borrowing illustration with its assumptions and limitations. Missing figures cannot be interpreted as zero.
- **Dead-end wording:** the Value panel opens the existing financial review dialog so homeowners can review/update figures in place. Saving uses the existing property-scoped path and cache-only refresh.

## Verified logic
| Area | Evidence / expected behavior |
| --- | --- |
| Paid off | Zero confirmed debt; full estimated equity; illustrative borrowing at 80% before costs; no stale rate/refi signal |
| No loan found | Conditional equity only; debt and borrowing capacity remain unknown |
| Known debt | Subtract the same balance from the same displayed value; borrowing amount floored at zero |
| Value missing | No fabricated value or borrowing capacity |
| Homeowner-only data | Value panel can show saved figures even if no provider equity ribbon exists |
| Maintenance | System confirmations are not completed work; actual recorded care earns credit |
| Home Score / System Info | Known system answers update their own metrics without creating maintenance history |
| Inspection findings | Urgency aliases are interpreted by the shared finding-level rules |
| Routine care | Undated suggestions are not scheduled obligations |
| Documents | Completion is category-based rather than inflated by duplicate documents |
| Financial storage | Reads/writes filter by owner and profile-derived property key |

## Remaining findings, in priority order
1. **High: financial answer replacement is not atomic.** `saveMyFinancialFact` writes the new fact, then clears incompatible facts in a separate call and ignores a false cleanup result. A partial failure can leave both paid_off and property_debt. A transaction/RPC with failure-path tests should replace this sequence. This audit does not modify the shared live database or pretend that client ordering makes it atomic.
2. **High before enabling home changes/multiple homes: system history scope.** Financial facts and unknown-system answers are property-scoped, but component service reads still use the homeowner account. A property migration/backfill is needed before supporting address replacement. The existing invitation flow prevents overwriting an established home. No historical rows were reassigned here.
3. **Valuation contract reconciliation:** six existing assertions fail in `mortgage-implied-value.test.ts` and `agent-today-trust.test.ts`. The old single-loan fixtures provide a merged LTV/current balance without the total and LTV provenance required by `reconstructMortgageValue`. Current rules deliberately reject unproven legacy merged ratios. The failures reproduce before these changes. Determine whether actual normalized provider payloads meet the current contract; do not loosen valuation provenance merely to make old fixtures green. No fresh lookup or live cached-record inspection was performed.
4. **UI/localization follow-up:** persisted Care plan titles are authored as English strings; full Spanish plan rendering is not established by the bilingual financial-panel checks. The legacy lender connection dialog also contains English copy. This change does not claim full-app Spanish completion.
5. **Release follow-up:** the email recovery changes still need an authorized live deployment and real-device email-return test. The sender's initial iPhone viewport shift was not reproduced in isolated browser fixtures and remains unresolved on the physical device.

## Validation
- 112 focused financial/score/maintenance/recommendation checks passed across 11 files. Final TypeScript check and production build passed.
- Full repository run: 958 passed, 9 failed, 164 skipped; 12 additional database test files failed initialization because psql is absent. Of the 9 failed assertions, 3 invitation-token tests passed when rerun with a local test-only signing secret; the remaining 6 valuation assertions reproduce on the pre-change code. Never use a live signing secret for these tests.
- 16 isolated browser scenarios passed: 390px/430px × English/Spanish × paid-off/no-loan-found/confirmed-debt/homeowner-value. Actual panel and dictionaries, mocked data/services; no horizontal overflow or page errors. These fixtures do not prove live database persistence or mobile Safari behavior.

## Preview acceptance after sync
Use the existing test account without changing its answers. Value should show confirmed property debt of $0, the correctly sourced displayed value, and an illustrative borrowing amount of $487,054 if that value remains $608,817. Confirm the 80% before-costs explanation and lender qualification note are visible in English and Spanish. Open Review or update my figures to check the existing dialog. Home and Value must agree on saved value/equity/debt. Do not publish automatically or send new invitations for this check.
