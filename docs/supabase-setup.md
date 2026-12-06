# BUS database and Supabase setup

BUS uses Supabase Auth and PostgreSQL through the existing cookie-aware clients
in `lib/supabase/client.ts`, `lib/supabase/server.ts` and `proxy.ts`.
Authentication pages and backend operations reuse those helpers. Do not introduce
a second session/client implementation for Sprint 4.

The developer reports all four migrations were manually applied to
`between-us-dev`. Historical API tests on the original three tables passed with
exit code 0, including timestamp protection; reflection browser persistence,
validation and two-user privacy were subsequently reported successful.
These are historical/developer-reported results. Today's hosted schema, policy
configuration and migration ledger still require read-only verification.

## Schema and grants

| Table | Ownership | Content | Authenticated access |
| --- | --- | --- | --- |
| `profiles` | `id` -> `auth.users.id` | Optional display name; creation time | Own CRUD |
| `check_ins` | `user_id` -> `auth.users.id` | Required emotion; optional note; creation time | Own CRUD |
| `journal_entries` | `user_id` -> `auth.users.id` | Optional title; required content; creation/update times | Own CRUD |
| `reflections` | `user_id` -> `auth.users.id` | Situation, facts, assumptions; optional perspective/next step; version/time | Own SELECT and restricted INSERT |

All tables enable RLS and revoke anonymous table access. Auth-user FKs cascade on
delete. Only dedicated approved environments should be used for destructive
account-deletion testing. Administrator/service roles are privileged and do not
demonstrate end-user isolation.

The first three tables have ownership policies for SELECT/INSERT/UPDATE/DELETE;
UPDATE checks both old and new ownership. Their creation-time triggers reject
changes after insertion, but initial direct API timestamps remain client-suppliable.
Journal `updated_at` uses transaction time (`now()`), so updates inside one
transaction can share a timestamp. Reflection clients can insert only ownership
and answer columns, and cannot override generated ID/time/version or update/delete
completed reflections. Whole-table INSERT can correctly be false for reflections:
inspect column grants, not just table grants.

Required emotion, journal content and reflection situation/facts/assumptions must
contain non-whitespace text. Database text classification follows PostgreSQL's
POSIX whitespace behaviour. Optional text remains nullable. UI-specific emotion
choices and Journal length limits are application validation, not additional
database constraints. There is no one-check-in-per-day constraint.

Profiles are created by application code after signup/confirmation when a session
exists, not an automatic Auth trigger. Check-ins, journals and reflections reference
Auth users and do not require a profile row first.

## Environment

Create `.env.local` from `.env.example` only if it does not already exist; do not
overwrite an existing configuration. Supply:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

The project reference comes from the project URL, not its display name. These
public variables identify the intended project; verified sessions plus grants/RLS
protect data. Never use database passwords, secret/service-role keys or access
tokens here. `.env.local` is ignored by Git. Restart development after environment
changes and rebuild/redeploy hosting after public-variable changes.

Supabase Auth must allow the intended callback origin at `/auth/confirm`, with a
suitable Site URL. The application confirms PKCE authorization codes, not arbitrary
email token formats. See the preview checklist for hosted callback verification.

## Migrations and read-only verification

Repository versions:

1. `20261116000100_create_bus_tables.sql`
2. `20261116000200_secure_bus_tables.sql`
3. `20261116000300_strengthen_validation_and_timestamps.sql`
4. `20261205000100_create_reflections.sql`

**Manual SQL Editor application does not by itself reconcile CLI migration
history.** First inspect the intended project's catalogs using
`supabase/tests/sprint4_read_only_audit.sql`. If the ledger exists, run
`supabase/tests/sprint4_read_only_migration_ledger.sql`. Both contain only SELECTs.
The [Sprint 4 guide](sprint-4-deployment-readiness.md) explains expected outputs,
column-grant interpretation and what to do when inspection is unavailable.

Before any automated deployment, compare ledger versions AND actual schema with
all four files. Missing/extra versions or drift require a reviewed reconciliation
plan and explicit approval for remote changes. Do not reapply old migrations,
reset the remote database, or repair history simply because a version is missing.
Do not edit applied migrations; future schema changes need new migrations.

A fresh target database needs the four reviewed migrations in order through an
approved workflow. This repository does not currently include Supabase CLI
configuration. CLI initialization/linking/deployment is separate operational work;
none is executed by these verification scripts.

## Testing and connection verification

See the [Sprint 4 local test commands and preview checklist](sprint-4-deployment-readiness.md)
and [shared browser acceptance checklist](sprint-4-acceptance-checklist.md).
Local PGlite tests create only disposable synthetic users/roles and data; they do
not connect to Supabase or certify hosted Data API configuration.

An authenticated read through the app can demonstrate connectivity; an empty
result alone does not prove privacy. For manually approved read-only API checks:

```text
GET https://YOUR_PROJECT_REF.supabase.co/rest/v1/check_ins?select=id&limit=1
apikey: YOUR_SUPABASE_PUBLISHABLE_KEY
Authorization: Bearer USER_ACCESS_TOKEN
```

Keep tokens private. For anonymous requests omit Authorization; access denial is
expected. Never use the publishable key as a bearer token. Review Data API exposed
schemas/custom permissions if legitimate reads fail; do not disable RLS.

`verify-database.mjs --run`, `verify-check-ins.mjs --run` and rollback SQL fixture
suites perform writes and require separate approval. They are not the read-only
audit. Use dedicated development users only and preserve sanitized evidence.
