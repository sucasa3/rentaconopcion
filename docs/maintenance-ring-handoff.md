# Maintenance ring evidence correction

## Fix
System installation confirmations and permit years no longer establish maintenance history. With only system answers and no due obligation, the ring stays neutral (dash, "No history yet" / "Sin historial aún" via the existing translation). The same answers still update System Info and Home Score through the existing query invalidation and scoring rules.

Recorded care and checklist completions still earn completion credit. Known overdue systems still count as open obligations; missing installation years and undated optional suggestions do not. Dated older completed work may show Up to date when there are no outstanding obligations. No database edits, migrations, provider calls or publishing are needed for this calculation change.

## Validation
44 tests passed across maintenance-health, system-review, first-run, and system-unknowns. Regression cases cover two known systems, all four known systems, permit-only dates, an overdue known system, actual care completion, and older completed work. TypeScript and production build passed.

## Preview acceptance
1. Reload the existing test homeowner with two recorded system years and no actual maintenance: Home Score remains preliminary, System Info remains 2 of 4, Maintenance reads No history yet rather than Up to date.
2. In isolated mocked fixtures, record one recent care completion: Maintenance becomes 100%. Add one overdue care obligation: 50%. Confirming more years must not add completion credit.
3. Check both English and Spanish at phone width. Real-device verification remains pending; no live account data was changed during development.
