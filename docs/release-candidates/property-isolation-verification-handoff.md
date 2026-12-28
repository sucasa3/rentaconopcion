# Stage 1 property-isolation verification handoff

Status: **not verified**. Do not apply `docs/release-candidates/home-property-isolation-stage1.sql` to the shared database.

## Existing work

- SQL draft: `docs/release-candidates/home-property-isolation-stage1.sql`
- Isolated SQL tests: `src/lib/__tests__/home-property-isolation-sql.test.ts`
- Local test runner: `docs/release-candidates/run-focused-worker-tests.sh`

## Blocker: PostgreSQL `dict_snowball`

The prior test attempt failed while initializing the disposable PostgreSQL instance. No Stage 1 assertions passed. `dict_snowball` is a PostgreSQL text-search dictionary module; an installation/version mismatch or missing PostgreSQL server files must be ruled out before interpreting any migration test failures.

In the *local disposable test environment only*:

1. Check `pg_config --version`, `pg_config --pkglibdir`, `command -v initdb`, `command -v pg_ctl`, and `command -v psql`. Confirm that the binaries and server module directory belong to the same PostgreSQL major version.
2. Inspect `/tmp/worker-local-pg/server.log` and the exact failing SQL statement. Check whether `$(pg_config --pkglibdir)/dict_snowball.so` exists (platform-specific extension may differ).
3. Install/repair the matching PostgreSQL server package in the **disposable runner**, or use a clean, matching PostgreSQL test image. Do not alter the hosted/shared database or remove production SQL to bypass this error.
4. Once the server initializes, run only the focused suite:
   `bash docs/release-candidates/run-focused-worker-tests.sh src/lib/__tests__/home-property-isolation-sql.test.ts`
5. Record the PostgreSQL version, exact command, assertion counts, failures, and any deviations from the hosted PostgreSQL configuration.

## Required review before migration approval

- Verify property-key normalization matches the existing TypeScript and SQL financial-facts rule, including apartment numbers, punctuation, and whitespace.
- Verify SECURITY DEFINER privileges, RLS, owner/agent consent checks, expected-property guards, optimistic versions, and trigger behavior with executable PostgreSQL assertions.
- Confirm historical NULL-key rows remain preserved and excluded from active property views, while remaining available for export and explicit future reassignment.
- Document the remaining account-scoped inspection findings, documents, and service requests; do not claim full property isolation until those paths are handled.
- Confirm that the app cutover is a separate coordinated release, not part of Stage 1.

## Safety gates

No shared-database migrations, production writes, merges, or publication without separate approval. Do not claim test success until the isolated PostgreSQL suite runs and passes.
