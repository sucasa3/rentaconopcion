# Home property-scoping correction — approval draft

Status: design only. No database migration applied or registered. No historical rows changed. Preview and production share the database.

## Reconciliation
GitHub main is 050d075a (PR #12). No December 28 onboarding branch or open PR was found. The only open PR was the older holiday offer draft.

Correction to the initial audit: there is no `home_plan_items` table. Items and selected keys are JSON inside `home_plans.plan`; completion state lives in `home_plan_state`. The migration must cover that actual layout rather than create an invented item table.

## Confirmed current state
Read-only live catalog checks confirmed:
- Service entries and system history have no property key.
- System versions have primary key `(homeowner_user_id, component_key)`.
- Plans have a unique `user_id`; plan state has unique `(user_id,item_key)`.
- Service/history/version authenticated access is owner-only SELECT; plan and state use owner-only ALL policies.
- `save_home_system`, `delete_home_system_entry`, and `get_home_systems_for_agent` currently use account-level versions and records.
- Agent access requires membership, active home-system grant, accepted connection and a linked unarchived client in the same organization. Retain all those checks, including on new RPCs.

## Proposed additive migration
The attached SQL is a preparatory, unregistered draft, not a deployable end-to-end cutover.
1. Add nullable `property_key` to all five actual existing tables: service log, versions, changes, plans, plan state. Old rows stay null unless evidence is approved.
2. Keep old account-level uniqueness and all legacy callers untouched. Simply adding a key cannot support two plans or two version counters per owner. Use parallel property-keyed versions, plans and plan state for new callers; do not drop existing constraints to make this work.
3. Owner-only SELECT on the new stores; no anon access and no authenticated direct writes. Future versioned RPCs will validate ownership and input and transact writes, with the same existing authorized-agent limits on system operations. Plan writes remain homeowner-only.
4. Existing service/history rows can continue sharing their append-only tables after the new property-aware writers and readers are ready. Null legacy rows never fall back into a different home's live score or AI context.

The proposed SQL intentionally performs no backfill and creates no new callable RPC. Approval of this draft does not establish that cutover is safe. The final migration with versioned RPC bodies and isolated database acceptance tests requires a separate review before application.

## Reliable association and backfill
- Derive keys using exactly the existing `profilePropertyKey` / `propertyKey` normalization, including unit text. No new identity scheme.
- A current profile address alone does not prove where an old system answer was saved. Neither a permit year, matching user id, nor a single presently known address establishes historical association.
- Only bind an old row when a contemporaneous immutable address snapshot or explicit homeowner confirmation proves the exact property. The inspected columns do not contain sufficient address evidence for automatic bulk binding.
- Keep ambiguous rows intact with null keys, accessible through an owner-only legacy review/export—not in active scores or recommendations.
- Preserve version/history sequence per property. Do not copy one account counter to multiple properties. Import an approved history chain atomically, or start a new property counter at zero if no chain is proven.
- Do not run activation-triggering INSERTs to backfill service logs. Setting an approved property key later should be an audited UPDATE, not a synthetic maintenance event.

## Reader/writer impact inventory
| Path | Required later cutover |
|---|---|
| home-maintenance.functions.ts | Property-filtered entries, history, versions; new save/delete RPCs; profile-row lock and expected-property guard |
| agent-home-systems.functions.ts + database get/save RPCs | Resolve property from authorized client context; confirm it matches homeowner's current property; keep every membership, connection and consent check |
| inspection-batch.server.ts | Filter recency checks, currentInstalledYear and version reads by confirmed property; never apply another property's report |
| home-plan.functions.ts | Property-keyed plan, items/selectedKeys JSON and item state; verify all save/delete errors; no stale old priority fallback |
| assistant.functions.ts | Filter saved plan and system answers using the same property as financial facts |
| agent.server.ts | Filter home context and action version reads by property; preserve access and approval checks |
| home-profile.server.ts | Filter service rows and reject/rebuild cached home_profiles if stored property differs; no provider purchase just to repair scope |
| use-home-record.ts, dashboard.tsx, SystemReviewCard, Care/history views | Shared property-scoped query keys, no stale cross-home cache; pending/failed reads must not appear empty/successful |
| home-record.ts, signals.ts, home-score.ts, home-plan.ts, maintenance-health.ts | Pure calculations remain unchanged; pass only the correct property's inputs |
| account.server.ts | Export new stores as well as unresolved legacy history; keep account-wide data deletion semantics |
| home_memory unknown answers | Keep byProperty values; remove legacy flat-key inference and account-wide unknown summary from property AI context during cutover |

Related cached home_profiles, inspection findings, documents and requests also require a property-evidence check before claiming whole-profile isolation. This draft does not silently expand into redesigning those tables. Existing account-scoped caches and historic data must not be presented as fully isolated until verified.

## RPC and rollout requirements
- New RPC names/signatures: old callers remain valid until a coordinated cutover.
- Lock the owner's profiles row, derive the canonical key server-side, compare the expected key, then lock the property's system version. A stale screen cannot save to a newly changed address.
- Save/delete plus history/version update remain one transaction. Unknown-answer changes require the same property/concurrency guard, not read-modify-write across an unlocked account row.
- Preserve `confirmed` vs `replaced`/`serviced` semantics and gift activation rules. Never widen invitation or professional access or release enrichment.
- Owners can update a previous home only through a separately approved property-selection model; the current app resolves one current profile address. Do not add a property switcher in this turn.
- No published old writer may create unscoped rows while new readers treat them as property-safe. Use a coordinated caller rollout or maintenance window; do not mirror two-property data back into one legacy plan.

## Rollback
For the preparatory migration, retain nullable columns and empty new stores; the old app continues to use existing tables and RPCs. Do not drop columns or purge rows.
After a later cutover, stop new writes first, retain every new property row and history, and revert callers only where the single-property legacy source can be proven correct. Do not blindly reactivate account-scoped readers for a multi-property account. Prefer a read-only safe state until reconciliation. Any rollback SQL is a new tracked migration, never edits to applied history.

## Required acceptance before applying final migration
Isolated PostgreSQL tests: owner/anon/agent/organization isolation; wrong or stale property; concurrent address change and saves; optimistic version conflict; save/delete rollback; ambiguous legacy data excluded; two plans/counters under one owner; historical exports; no maintenance activation from confirmations/backfill; unchanged professional permission checks. Preview UI: English/Spanish 390/430, saved-answer reload, partial/unknown/deferred flows, documented concern retained, two-property data/cache isolation.

## Current blockers
Production-backed two-property system/plan isolation is not corrected by this frontend turn. The attached SQL is not yet an executable cutover migration, and the final property-aware RPCs/backfill remain approval-gated. No shared database change is authorized here.
