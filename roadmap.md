## Home Profile activation — Dec 28
- [x] Reconcile branches and prepare property-scoping SQL/design, rollback, and impact assessment; do not apply.
- [x] Apply approved homeowner wording, save feedback, translations, and property-specific insight history.
- [x] 61 focused tests, build OK, production build passed; four mocked EN/ES 390px/430px flows passed (save/reload, unknown/deferred, mixed badges, documented concern, clear-error, translated address).
- [ ] Full persisted two-property systems/plans isolation: awaits approved complete migration/RPC cutover; preparatory SQL/design only, not applied.
- [ ] Native mobile keyboard and real-account end-to-end activation remain unverified; shared database writes prohibited.

# Roadmap — Agent experience repair (Oct 22, 2026)

## Home/Care review navigation — Dec 15
- [x] Always show Home’s secondary systems action; add Care’s top review entry; open the existing review above priorities and scroll it into view (EN/ES).
- [x] Three entry paths checked at 390px in both languages with isolated home/priority responses and writes blocked; no lookup, AI call, account creation or publication. Existing confirmation, score and activation logic untouched.

## Conversational homeowner first run — Dec 14
Source: uploaded brief "Implement a focused conversational version". Preview only; minimize build and AI calls.
- [x] Keep welcome/goals; replace discovery + confirmation screens with one Ask SuCasa conversation, typed/quick replies, skip and deterministic fallback.
- [x] Three selectable supported actions shaped by sell vs keep-as-rental answers; persist through the existing Home Plan and show after reload.
- [x] Keep estimates explicit, remove "~0 yr left", no maintenance-history writes or campaign-activation changes.
- [x] Focused sell/rental/fallback tests and signed-in preview verification; do not publish.
- [x] Dec 15 fix: the app (not the assistant) picks each next question so quick answers match and never repeat; "Just exploring" leads to an exploratory plan; verified in preview EN (Spanish and real-home account not walked on screen).

## Christmas package purchase and onboarding — Dec 9
Source: uploaded brief "Build the Christmas package purchase and onboarding flow" (Neil Terc). Preview only; Stripe test mode.
- [x] Package cards with prices on both offer pages (EN/ES), replacing the bottom walkthrough/sample buttons; checkout form with name, email, office and (closing page) office type.
- [x] One-time card checkout; purchase granted only by the verified payment confirmation; repeat confirmations create one purchase, one office, one campaign and one email.
- [x] 12-month term from the payment date for new purchases; launch date kept separate; no existing campaign needed a decision (the only earlier campaign has no package).
- [x] Thank-you page (processing, confirmed, failed, expired, unknown) and onboarding email in EN/ES; Admin purchase list with email retry and move-to-existing-office.
- [x] Tested in Stripe test mode: three prices, both pages' office types, cancel, failed, expired, pending, duplicate confirmations, mobile EN/ES.
- [ ] Admin purchase list not opened on screen — the available sign-in (neil@sucasa.com) has no Admin access; its data was checked directly.
- [ ] Bank transfer / pay-later methods are off (card only) until Neil wants them — they need two more confirmation events switched on in Stripe.
- [ ] Buyers have no self-serve upload; lists stay Admin-assisted — awaits a decision on an office upload screen.
- [x] Dec 9: automatic confirmation verified in test mode — Stripe delivered the checkout event itself to the preview endpoint (Client Gift, title office): one paid purchase, 1,000 allowance, one draft campaign, one onboarding email. Live endpoint is enabled and subscribed to checkout.session.completed; live key may create products/prices.
- [ ] Before real purchases: publish (published site is still the Dec 2 version); no live package payment has been made yet.
- [ ] Stripe's payment page also offers Link options (bank, Klarna) beside cards; only card was tested — live endpoint is not subscribed to delayed-payment or expired events.
- [ ] Three test purchases ("[TEST] Christmas gift — …") remain in Admin for review; remove when no longer needed.

## Focused Christmas offer copy — Dec 8
- [x] Short EN/ES introductions and standalone office benefits; lender eligibility stated once in package details; family description remains alt-only.
- [x] Shared Eastern-time offer deadline, independent of purchased package term; no sending, billing, uploader or publication changes.
- [x] Two deadline tests and preview checks passed; both pages at 390px in EN/ES fit without overflow, mail/sample links work, and the expired line switches correctly. No publishing.
- [x] Removed the office-benefits invitation-approval bullet and the agent-gift homeowner-permission bullet from both pages in EN/ES; setup approval steps remain unchanged.

## Christmas package foundation — Dec 8
Source: uploaded brief "Implement the SuCasa Christmas package foundation" (Neil Terc). No publishing, sending, charges or paid lookups.
- [x] One package definition (Starter / Client Gift / Plus), office type, lender link, launch and end dates, intake limit kept separate (migration 0058, add-only).
- [x] Activation allowance enforced when activation completes; once per household; maintenance entry always kept; earlier campaigns marked "Needs assignment".
- [x] Waves (two for Plus, shared allowance), lender two-seat floor, borrower-review entitlement stored separately, office totals limited to own counts.
- [x] Admin controls on the Invitation campaigns section; tagline on both offer pages (checked at 390px, EN/ES).
- [x] Admin controls checked signed in as neilterc@hotmail.com on a fictional campaign (removed afterwards); earlier campaign shows "Needs assignment" with its 2 / 5 intact.
- [ ] Authorizing a person and linking a lender organization were not clicked through in Admin — no fictional office user or branch to use.
- [ ] Homeowner-facing wording when an activation is not counted — no homeowner screen shows campaign status today; awaits approval of where to show it.
- [ ] A lender organization on a plan without team features gets the second seat but still cannot send a team invitation — awaits a decision.
- [ ] Deferred by the brief: checkout, office reporting screen, borrower-review importer, delivery.

## Christmas offer pages — Dec 7
Source: uploaded brief "Build two Christmas offer pages in preview" + offer deck (Neil Terc). Preview only; no publishing or sending.
- [x] /lenders/offer and /christmas-gift on one shared layout (EN/ES), deck photos, email CTAs to neil@sucasa.com, sample link to /report; checked at 1280px and 390px.
- [x] Dec 8: hero buttons removed, new headlines/intros, lender "What this does for your branch" section (EN/ES); checked at 390px and 1280px.
- [x] Dec 8: lender tiles now one branch / up to 2 staff / 500–2,500 activations by package; ES heading "Beneficios para su sucursal".
- [ ] Closing-firm package terms — none approved in the project, so the section is left out; awaits Neil.
- [ ] Spanish wording written by the builder — awaits Neil's review.


## Invitation campaigns — Phase 1 (Dec 4)
Source: uploaded spec "Proceed with Phase 1: campaign ownership, recipient intake and secure claims" (Neil Terc). No sends, charges, lookups or publishing.
- [x] Add-only storage (0056/0057): firm, campaign, household reservations, source rows, send ledger, campaign claim links; internal access only.
- [x] Atomic, idempotent intake; firm + agent sources share one household slot; address-only/email-only matches held for review.
- [x] Firm-direct claim without an agent; wrong recipient, expired/replaced and cross-firm links rejected; claim stops reminders.
- [x] Draft/approved/paused with renewed approval on changed sending details; fixed EN/ES copy; monthly limit kept.
- [x] Admin page section with separate counts; 37 focused tests (13 local PostgreSQL, 24 mocked).
- [ ] Admin section not opened as an admin account yet — needs a check signed in as an admin.
- [ ] Review decisions for held rows, agent-side selection of clients, firm-facing report screen — not built; await approval.
- [ ] Delivery (GoHighLevel or managed email), reminders job, publishing — out of Phase 1; await approval.

## One roster results area — Dec 1
- [x] Agent and lender rosters show matching homes and retained contacts together under search, with separate counts; no migration needed.
- [x] Verified in preview at 1280px and 390px for neil+agent and neil+loanofficer (search, filters, paging, in-place edit restored); not published.

## Signed-in public navigation — Dec 1
- [x] Link signed-in agents and lenders to their existing workspaces in EN/ES without changing access.
- [x] Verified 14 focused checks, preview build OK, and signed-in homepage → agent/lender workspace navigation on desktop/mobile; not published.

## Lender client panel — Nov 20
- [x] Clarify connection badges, next action, property details and empty signals; verified activated fixture at 390px and desktop without writes; 19 invitation tests pass, preview build OK.

## Contact-only reverse owner search — Oct 29
- [x] Complete $0 local mock orchestration + PostgreSQL flow demonstrated for agent/lender: 84 tests pass including multi-property review, capacity recovery, duplicate/concurrent checks, owner RLS and separate enrichment grants. Read-only inspection found no eligible phone-only or never-searched phone+email contacts; Elsa is the only real phone contact and was already searched.
- [x] Connect retained agent/lender upload contacts to selectable, separately bounded reverse-search approval; default off, restricted to Neil's two test accounts.
- [x] Durable repeat/click protection, suppression, ambiguous-match review, book dedupe, capacity waiting, separate property-enrichment approval; review SQL prepared only.
- [x] 69 focused local checks passed and fixture screen verified; retained four contacts have never been searched but are synthetic and blocked from paid searching. Local mock test proposed at $0; eventual two-real-contact test max estimated $0.60 requires eligible retained contacts and approval.
- [x] Oct 30: conflicting phone/email results go to review; prior-search check shared by Test Lab + upload workflow (summary, approval, reservation RPC); 79 focused tests pass.
- [ ] Controlled hosted integration and enablement — awaits Neil's approval; Amalia, earlier pending homes and rewards unchanged.

Source: uploaded spec "We have identified two critical issues" (Neil Terc). No publish without approval.

## Priority 1 — Automatic enrichment on manual add
- [x] Manual agent add → cache-first, then auto BatchData lookup within plan/usage limits (enrichment-auto.server.ts)
- [x] Minimal anti-abuse controls (one dispatch per add, 50/month per book, budget envelope); bulk uploads unchanged
- [x] No auto-release of paused queues or other customers' records; isolation/dedupe/attribution preserved
- [x] Add-page toast shows enriched / cached / no-match / failed / queued states
- [x] Elsa Milena Sierra + Daniel Romero (2 homes) enriched via the new path — 3 lookups, all matched
- [x] ATTOM stays off

## Priority 2 — Trustworthy Agent Today
- [x] Monitored shows 86 properties + 33 owners; unique-contact counting added
- [x] "Need attention" = genuine contact-level total (32), not the 25 query cap
- [x] "Follow-ups due" = real to-dos only (1); opportunity suggestions separated
- [x] Queue grouped by contact (email/phone/name); cards show "N homes on your list"
- [x] Removed artificial Hot: year-built condition guesses capped, never-contacted bonus removed, nominal-transfer appreciation claims blocked
- [x] Wide-disagreement guard: contradictory records → review-only value, equity claims suppressed (Eduardo Soto fixed)
- [x] Owner-mismatch flag built (activates on records with owner names; Amalia's old records lack owner data)
- [x] Validated in browser as the live agent account

## Status
- 602 tests passing (19 new/updated); build OK; preview only — NOT published, awaiting approval

## Explore Your Mortgage Options (/money) — Oct 28
- [x] Agent-confirmed lending contact, homeowner card, consent modal, LO book + opportunity + email
- [x] Atomic inbound inquiry delivery, capacity-safe staging, public-record access, selected contact and optional snapshots; marketing off, enrichment held
- [x] 50 focused checks passed, including 9 real PostgreSQL transaction tests on an isolated local fixture; build OK; signed-in neutral /money desktop/mobile verified
- [ ] Confirm designated-homeowner → LO Today/book in live sessions and notification receipt — no active designations/requests; prior synthetic LO email bounced; full linked-account flow remains unverified
- [ ] Spanish live-session confirmation — saved profile language overrides device setting; translations and recorded consent are covered by focused tests
- [ ] Legal review (RESPA) and NMLS verification — awaiting attorney/user

## BatchData Reverse Lookup — Phase 1 (Oct 29, 2026)
Source: uploaded spec "Implement Phase 1 of SuCasa's BatchData Reverse Lookup" (Neil Terc). Preview only, no publish, no paid calls without approval.
- [x] Secure secret entry for separate reverse-lookup token (BATCHDATA_REVERSE_API_KEY); property-lookup key untouched
- [x] Verified docs: endpoint /api/v3/property/reverse-skip-trace, option spelling propertyOwnersOnly; DISCREPANCY: docs say owner-only filters BEFORE the 3-person limit (up to 3 billed results/item), not 1 result/$0.10 max as Ricky stated
- [x] Controlled single-contact lookup: workspace-scoped, validated inputs, cache/dedupe, monthly spend cap, durable pre-call record, no auto-retry
- [x] Review states: matched / needs_review / no_match / invalid_input / provider_error; multi-person responses flagged and held
- [x] Explicit handoff action: approved property → contact address (never overwrite) + enrichment queue only (no grant, no paid property lookup)
- [x] Separate cost tracking: estimated vs provider-confirmed, $700 wallet as unverified starting estimate
- [x] Offline fixture tests — 20 passed, no paid calls; live test proposal: 3 known contacts, max est. $0.90 (3 items × up to 3 results × $0.10)
- [x] Approved live test (Oct 29): 3 lookups, no retries — Elsa Milena Sierra no_match, Eduardo Soto no_match, Amalia Manzo matched (1 person, owner at 3683 Maple Forge Ln; book address 4063 Poplar Springs Rd appeared rank 2). Est. spend $0.10 of $0.90 budget; billing_basis estimated, not provider-confirmed. No approvals, handoffs, enrichment, or publish.

## Mixed-list upload workflow — Oct 29
Source: uploaded spec "Your findings identify the gap. Implement the mixed-list upload workflow".
- [x] Offline planner (src/lib/upload-intake.ts): per-row outcomes, contact-only kept, waiting-for-capacity, re-upload dedupe, cache reuse, batch spend approval — 15 tests pass for agent + lender (Oct 29)
- [x] Wired into agent + lender importers behind MIXED_UPLOAD_USER_IDS (off); staging + spend-approval SQL prepared unapplied; 15 local-database + 17 offline checks pass
- [x] Migration 0048 applied, published with flow off, enabled only for neil+agent and neil+loanofficer; controlled test passed Oct 29 (1 paid lookup, $0.10 est., no match; saved record $0; agent rows waiting for capacity; re-uploads added nothing)
- [x] Upload screens: per-upload results (every row), batch approval showing paid lookups + max $ before confirm; limits enforced server-side; saved records use a zero-dispatch grant (Oct 29)
- [x] Older multi-home test aligned with the feature being on (checks both flag states)
- [x] Opt-out check now includes phone numbers for uploads
- [ ] Implement lossless agent/lender mixed-list staging and routing, cache-first execution, bounded batch authorization, capacity disclosure and truthful upload-scoped completion reporting.
- [ ] Verify both upload paths with offline fixtures and isolated database acceptance; reconcile original 1,948 vs 1,322 only with identifiable source; propose bounded live test without executing it.
- Blocker: main and newly created "Mixed-list upload — isolated preview" draft both explicitly share the live database. Existing household-storage isolation requirement prohibits changing real import/storage behavior here; no importer edits, schema changes, original-upload replay, queue release, provider calls, Amalia approval, outreach, subscription changes or publication performed. Draft instructed to stop on shared database and report read-only/offline findings only.

## Lender roster facts alignment — Dec 2
- [x] Roster and lender client search read the profile's gated facts (`readLenderBookFacts`); unknown stays "—", totals state coverage
- [x] Homeowner review brief: one model invocation per request, then the deterministic brief
- [ ] Roster request is about 1.2s slower in preview (cached-record read plus sequential scope lookups) — waiting on a decision to optimize the shared scope lookup
- [ ] Agent-book client search still uses the loan-derived estimate (unknowns no longer shown as 0) — canonical alignment not requested yet


## 2027 homeowner-planning offer (Dec 15, 2026)
- [x] Deadline and date-based checkout cutoff removed; both pages, dialogs, thank-you page, payment descriptions and onboarding email reworded in English and Spanish; red accents replaced with navy and orange
- [x] Checked both pages at phone and desktop size in both languages; one test-mode Starter purchase reached a paid order, one draft campaign (500 activations) and one sent onboarding email
- [x] Database: purchased campaigns are now named "Homeowner planning — [office]" (migration 0061, applied)
- [ ] Package name "Client Gift" and the homeowner invitation subject "A gift for your home from …" still use the word gift — waiting on Neil's decision
- [ ] Website changes are not published; live Stripe products are created on the first live purchase

## Phase 1 — instant value and personalization — Dec 18 (preview only, paused to save credits)
- [x] Amortized homeowner balance, equity states, optional homeowner figures panel, preliminary Home Score, dynamic recommendation card, six-goal onboarding wording, SuCasa AI snapshot (EN/ES). Rule tests pass.
- [ ] New table `homeowner_financial_facts` awaits Neil's approval (review file in src/lib); until added, saving a figure shows "not switched on yet".
- [ ] Phone check passed once for the three homes, headings and Spanish; re-run still needed after the onboarding value fix, plus the new-homeowner walkthrough, the build-wealth rental card and screenshots.
- [ ] Not done: keeping extra provider fields on future lookups.
