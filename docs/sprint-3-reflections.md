# Sprint 3: Guided reflection and private storage

Olaniyi's two reflection tasks are implemented locally: guided facts-versus-assumptions prompts and saving/revisiting completed reflections. Private Journal remains separate work owned by Mirian. This document records local verification on 2026-12-05 and subsequent user-reported development verification. It does not claim production deployment.

## Feature and source ownership

- `app/reflections/page.tsx`: authenticated guided form and paginated saved history (20 per page).
- `app/reflections/[id]/page.tsx`: authenticated completed-reflection detail. Missing and another user's IDs both return 404.
- `app/reflections/reflection-form.tsx`: required situation, facts and assumptions; optional alternative perspective and next step. Errors retain answers; confirmed saves clear them. Pending saves disable controls. A confirmed save remains successful if cache refresh fails.
- `app/reflections/reflection-date.tsx` and `reflections.module.css`: deterministic UTC dates and scoped responsive presentation.
- `lib/reflections/`: shared prompts/contracts, input validation and authenticated persistence/reads.
- `app/reflections/actions.ts`: server action; validation and authentication run on every request.
- `app/components/app-shell.tsx`: adds Guided reflection navigation. Coordinate this shared file with Mirian when integrating Journal.

Existing Supabase clients, session cookies and `requireUser` are reused. No authentication files or Journal implementation were changed. No service-role key is used. Draft answers remain in component memory and are lost when leaving/reloading the page; persistent drafts are outside this scope. Completed entries are read-only; editing/deleting reflections is outside these two tasks.

## Database and deployment prerequisite

`supabase/migrations/20261205000100_create_reflections.sql` adds only `public.reflections`, an ownership/history index, RLS and grants/policies. Existing migrations and tables are unchanged.

The schema has a generated UUID, Auth user FK with cascade deletion, three required non-whitespace answers, two nullable optional answers, a fixed prompt version and a generated creation timestamp. PostgreSQL POSIX whitespace checks match the existing database's validation approach. Application validation additionally trims JavaScript whitespace when testing whether an answer is blank; meaningful input is preserved.

Authenticated clients receive SELECT and INSERT on the six answer/ownership columns only. Ownership is derived from verified Supabase Auth on the server and enforced again by RLS. Direct API clients cannot insert generated IDs/timestamps/versions, update records, delete records, or access another user's reflections. Anonymous clients have no table privileges. Supabase administrative/service roles remain privileged and must never be exposed to the browser.

**The user manually applied this migration to `between-us-dev`**, reported SQL Editor success, and confirmed Guided Reflection now works. The three earlier migrations were also manually applied; reconcile/verify all four entries in its migration ledger before any automated deployment. Inspect actual remote schema/history before choosing any migration-history repair. Do not blindly replay old migrations or run a blanket push/repair. If custom Data API restrictions are enabled, separately verify that `public.reflections` is exposed and authenticated access is allowed; local PostgreSQL tests do not exercise the hosted Data API configuration.

Use the existing ignored `.env.local` URL and publishable key. Do not add passwords, session tokens, database URLs containing credentials, or service-role keys to tracked files. The user confirmed sign-in works in development. Authentication implementation was not changed by this feature.

## Local checks and results

These commands do not write to Supabase:

```sh
npm run lint
npx tsc --noEmit
npx next build --webpack
node --test scripts/*.test.mjs
```

ESLint, standalone TypeScript and Webpack production build passed. Both reflection routes appear in the production build. The complete local suite passed **40 tests, 0 failures, 0 skips** with the optional in-memory PostgreSQL engine enabled. Without that engine, the SQL test explicitly skips; the other 39 tests run normally.

The 16 new tests cover required/optional text, spoofed fields, verified ownership, missing sessions, safe errors, stable pagination, private detail lookup, successful/failed cache refresh, form draft retention, pending controls, UTC rendering and real PostgreSQL migration/RLS/grant behaviour. Existing 24 regression tests also passed. Component tests use actual TSX with a small hook harness and server rendering; they are not browser end-to-end tests.

To reproduce the isolated SQL test, install the test engine outside the repository (no project dependency change):

```sh
BUS_SQL_TMP="$(mktemp -d /tmp/bus-reflections-sql.XXXXXX)"
npm install --prefix "$BUS_SQL_TMP" --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.1
BUS_PGLITE_MODULE="$BUS_SQL_TMP/node_modules/@electric-sql/pglite/dist/index.js" node --test scripts/*.test.mjs
```

The SQL runner creates an in-memory PostgreSQL instance, synthetic Auth users/roles and a minimal `auth.uid()` shim, then applies all repository migrations in order. It runs `supabase/tests/reflections_security.sql`, asserts all fixture rows rolled back, checks the FK rejects a nonexistent owner, and closes the instance. This verifies real SQL/RLS behaviour with a simulated Supabase Auth context, not hosted Supabase Auth/PostgREST.

The rollback SQL script requires `bus.test_user_a` and `bus.test_user_b` session settings. For a separately approved development run, use two existing dedicated Auth user UUIDs, never production users:

```sql
SELECT set_config('bus.test_user_a', '<TEST_USER_A_UUID>', false);
SELECT set_config('bus.test_user_b', '<TEST_USER_B_UUID>', false);
-- Then execute the complete reflections_security.sql in the same session.
```

The script fails if IDs are missing/identical/nonexistent. It switches into authenticated/anonymous roles and raises exceptions on failed assertions. Successful checks emit individual `PASS` notices; some SQL editors hide notices, so inspect messages and ensure the entire batch, including `ROLLBACK`, ran. It performs no Auth mutations and touches only temporary reflection fixtures. If execution is interrupted before rollback, issue `ROLLBACK` before continuing. No live SQL test was run during implementation.

## Shared browser acceptance before calling the feature complete

After the approved migration and working sign-in are available:

1. Signed out, open `/reflections` and a detail URL; verify sign-in redirection and safe return destination.
2. User A: submit empty/space/tab/newline required answers; see field errors and no saved entry. Save multiline answers with optional fields blank, then with them populated.
3. Confirm one successful save, cleared form, current history and readable detail. Reload/sign out and back in; confirm durable storage.
4. User B: save a separate reflection; verify each user sees only their own history. Paste A's detail URL as B; expect 404. Test anonymous REST access with the publishable key; expect denial, never private rows.
5. Verify direct authenticated REST attempts to spoof `user_id`, generated columns, UPDATE or DELETE are rejected. Use dedicated development fixtures only; approve and arrange privileged cleanup because normal clients intentionally cannot delete completed entries.
6. Save more than 20 dedicated test reflections and check stable newer/older history navigation. Confirm error states differ from empty history and malformed page values return 404.
7. Simulate a network/session failure; answers remain, feedback is safe, and ambiguous save feedback advises checking history before retrying. Try keyboard/mobile layouts and screen-reader labels/error associations.
8. Re-run existing check-in and Mirian's Journal checks after integration. Review the combined AppShell navigation together.

## Development acceptance evidence

The user reported completing reflection persistence after reload, rejection of blank/whitespace-only required answers, and two-user isolation (history and private detail URLs). These are user-reported browser results, not independently observed automated end-to-end results. The user applied the migration manually; the agent did not run hosted migrations or live database tests.

Remaining deployment dependencies: migration-history reconciliation, combined Journal/check-in/reflection regression testing, and preview-host Auth/environment configuration. Broader checklist items above remain unverified unless separately recorded.
