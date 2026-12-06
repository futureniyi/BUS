# Sprint 4 backend verification and deployment readiness

Owner: Olaniyi Bello. Branch: `olaniyi-s4-backend-verification`, based on `main` at `a41e8bd`.

## Implemented scope and coordination

BUS implements email/password authentication, protected routes, Daily Emotional Check-in, Private Journal CRUD, Guided Reflection, and private reflection history/detail. Mirian's Journal came through PR #7; reflection storage and the check-in refresh fix came through PR #8. Do not rebuild these features.

Olaniyi owns backend verification, database/security inspection and this delivery documentation. Mirian owns Journal refresh synchronization/date rendering, interface tests and dashboard labels. This branch changes Journal backend/actions and tests, not her components, styles, shared contracts or authentication. The Journal actions retain the existing response shape; confirmed mutations stay successful if cache revalidation throws, and the existing UI already requests a router refresh after success. Coordinate these action changes if Mirian also needs to edit them.

## Backend fixes and local evidence

`scripts/journal-backend.test.mjs` loads the actual TypeScript backend/actions with mocked Supabase/Next boundaries. It covers verified-owner creation, newest-first owner reads, owned update/delete filters, foreign/absent results, missing sessions, configuration/auth/query failures, input boundaries, generated-field injection stripping, and cache failures after successful mutations. It does not prove hosted RLS or browser behaviour.

Two tests failed before the backend fixes: null query data was treated as empty history, and a successful mutation followed by a cache exception was reported as failure. Journal reads now reject null data; Journal actions preserve confirmed mutation results without repeating the write. There is no new retry or interface contract.

`scripts/database-security-sql.test.mjs` uses disposable in-memory PostgreSQL with simulated Auth roles/users/`auth.uid()`. It applies all four migrations; checks own CRUD, cross-user read/update/delete restrictions, ownership-transfer denial, anonymous denial, missing-JWT-subject denial and creation-time protection; checks journal `updated_at` across transactions; and validates the read-only audit/ledger queries against local fixtures. Existing reflection SQL tests check restricted generated-column inserts, immutable completed records, ownership and validation. All temporary data is discarded with the engine; no remote project is contacted.

## Local verification

```sh
npm run lint
npx tsc --noEmit --incremental false
npx next build --webpack
node --test scripts/*.test.mjs
```

The database tests require an optional temporary PGlite engine. Without it, both SQL test cases explicitly skip; do not record skips as passes. To enable them without changing project dependencies:

```sh
BUS_SQL_TMP="$(mktemp -d /tmp/bus-s4-sql.XXXXXX)"
npm install --prefix "$BUS_SQL_TMP" --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.1
BUS_PGLITE_MODULE="$BUS_SQL_TMP/node_modules/@electric-sql/pglite/dist/index.js" node --test scripts/*.test.mjs
```

Verified local results on this branch:

| Check | Result |
| --- | --- |
| ESLint | PASS |
| TypeScript, no emit/incremental disabled | PASS |
| Webpack production build | PASS |
| Full local suite with PGlite enabled | 53 passed, 0 failed, 0 skipped |
| Added Journal regressions | 12 passed (two initially failed before the fixes) |
| Added original-table SQL security/audit test | 1 passed |

The existing 40 tests remain passing. No dependencies or package scripts changed.
These checks are not browser end-to-end tests, and simulated Auth is not hosted
Supabase Auth/PostgREST. The build regenerated `next-env.d.ts`; its exact prior
contents were restored to preserve the developer's existing uncommitted change.

## Database migration inventory

| Version | Purpose |
| --- | --- |
| `20261116000100` | Profiles/check-ins/journals, defaults, FKs, indexes, journal update trigger |
| `20261116000200` | Authenticated CRUD grants and twelve ownership RLS policies |
| `20261116000300` | Standard-whitespace validation and immutable creation-time triggers |
| `20261205000100` | Reflections, owner/history index, two RLS policies and restricted grants |

The developer reports all four were manually applied to `between-us-dev`. Historical live API tests on the first three tables passed (see Sprint 1 evidence). Reflection persistence, whitespace validation and two-user isolation were later reported by the developer. These reports do not establish today's hosted schema/ledger state. No administrative database connector is available in this session; the publishable application key is not an administrative catalog connection. Hosted inspection remains pending.

### Exact read-only inspection procedure

1. Select the intended development project in Supabase SQL Editor. Confirm its identity privately; never paste credentials or personal data into evidence.
2. Execute the complete `supabase/tests/sprint4_read_only_audit.sql`. It contains only catalog SELECTs: no user records, mutations, session-role changes or migrations.
3. If its first query identifies `supabase_migrations.schema_migrations`, execute `supabase/tests/sprint4_read_only_migration_ledger.sql`. If absent or access is denied, record ledger status as unverified; do not create/repair it. Missing, extra or mismatched versions require review, not automatic repair. Presence alone does not prove SQL/schema equality.
4. Compare all returned columns/defaults, constraints, indexes, functions/triggers and policies with the four migration files. Save sanitized output and the project/environment name in review evidence; do not query or export journal/reflection content.
5. Inspect the project's Data API settings separately: `public` must be exposed and any custom permission configuration must allow intended authenticated access. Catalog grants do not prove Data API routing or end-user JWT behaviour.

Expected audit output:

- All four tables exist and have RLS enabled. `force_rls = false` is not itself a failure: normal application roles are not table owners. Administrator/service roles are privileged and cannot demonstrate end-user isolation.
- `authenticated` has public schema USAGE. Original three tables allow SELECT/INSERT/UPDATE/DELETE and deny TRUNCATE/REFERENCES/TRIGGER. Anonymous roles have no table privileges.
- Reflections: authenticated whole-table SELECT is true; whole-table INSERT can correctly be false. Column INSERT is true only for `user_id`, `situation`, `facts`, `assumptions`, `perspective`, `next_step`. INSERT on `id`, `created_at`, `prompt_version` is false. UPDATE/DELETE and anonymous access are false.
- Twelve ownership policies exist across profiles/check-ins/journals, plus own SELECT/INSERT for reflections. Review expressions and any extra permissive policies, not just counts. Profiles use `id`; other tables use `user_id`; UPDATE on the original tables checks both old and new ownership.
- Auth-user FKs cascade on deletion; required text has nonblank checks and NOT NULL; timestamp defaults/indexes match migration files.
- `profiles_protect_created_at`, `check_ins_protect_created_at`, `journal_entries_protect_created_at` and `journal_entries_set_updated_at` are enabled. Trigger functions are security-invoker with an empty search path. Reflections are protected by grants rather than update triggers.
- Ledger should contain the four expected versions with `recorded_and_in_repository`. An empty/missing ledger is plausible after manual SQL Editor application but is not reconciled. Never blindly replay, reset or repair it.

Do not run `db push`, history repair, remote reset or live fixture tests as part of this inspection. Any reconciliation/migration action requires a separately reviewed plan and approval. A new target database must receive the reviewed schema before the app uses it; do not assume the development project's data/schema exist elsewhere.

## Security boundaries and remaining limits

Server operations verify users with the existing cookie-aware client; update/delete queries include the verified owner, and RLS independently protects direct API requests. Profiles ownership uses the Auth ID. Journal input constructs an allowlisted write payload, so extra submitted identity/time fields are discarded; check-in/reflection validators reject unexpected keys. No frontend gate substitutes for these checks.

The first three tables permit client-supplied creation timestamps on initial direct API insertion, though later changes are blocked. Direct API clients can also use free-text emotions and Journal lengths beyond UI limits; existing database constraints enforce nonblank text, not the UI vocabulary or length caps. These are documented contract differences, not evidence of cross-user access. Clarify whether stricter direct-API limits are required before proposing a new migration. Reflections' column grants prevent generated-value overrides.

Existing live runners are opt-in, not safe read-only audit tools: `verify-database.mjs` creates/deletes records (including profiles), and `verify-check-ins.mjs --run` creates fixtures after project checks. Never execute them against production or ordinary users. Reflections intentionally have no client DELETE privilege, so hosted write-test cleanup must be planned with approval. Do not weaken RLS for testing.

No dedicated Auth/callback regression suite or browser E2E suite currently establishes the entire flow. Mirian's Journal stale-state/date fixes and combined browser validation remain separate work. Dependency advisory review and hosting settings are not certified by a credential-pattern scan or build.

## Preview deployment checklist

- [ ] Merge approved stabilization changes through PRs and run the combined checks.
- [ ] Verify intended database schema, RLS, grants, Data API access and migration ledger; document any reconciliation before automation.
- [ ] Choose and record the preview database target. Use development accounts and non-sensitive data; do not expose an unintended production environment.
- [ ] Configure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the hosting environment before building. They are browser-visible. Never put database passwords, service-role keys or session tokens in public variables.
- [ ] Use the verified Webpack build command (`npm run build -- --webpack`) unless the actual hosted default Turbopack build has been separately verified. `npm run build` currently selects Turbopack. No package script is changed here.
- [ ] Set the appropriate Supabase Auth Site URL and allow the exact preview/production callback at `https://<host>/auth/confirm`. Retain the required development callback. Verify return destinations containing `next` work with the actual allowlist.
- [ ] The app's callback accepts PKCE `code` exchange. Confirm emails opened in the intended browser/session complete that flow; arbitrary dashboard magic links/token-hash templates are not certified as supported. Do not treat successful password login as proof of confirmation delivery.
- [ ] Redeploy after changing public environment variables. Record Node/runtime/build settings and the deployed commit.
- [ ] Run `docs/sprint-4-acceptance-checklist.md` locally and on preview. Record actual results, environment and tester; leave untested items pending.
- [ ] Review logs for failures without logging credentials or private entries. Identify the previous known-good deployment for rollback; do not roll back database changes destructively.

No deployment, hosted migration/history repair or live test execution is authorized by this checklist.

## Sprint Record progress notes

Olaniyi prepared focused Journal backend/action regression coverage and expanded
isolated PostgreSQL security verification. Fixed false failure after confirmed
Journal mutations when cache invalidation throws, and distinguished failed/null
Journal reads from genuinely empty history. Reviewed all four migrations and
prepared SELECT-only hosted schema/privilege/RLS and migration-ledger audits.
Updated setup/deployment documentation and the shared acceptance checklist.
Local lint, TypeScript, Webpack build and 53 tests passed. Hosted verification,
Mirian's frontend fixes, browser acceptance and preview deployment remain pending.
No remote changes, commits, pushes, merges or deployments were performed.

Suggested commit message:
`Stabilize Journal backend and add Sprint 4 security verification`
