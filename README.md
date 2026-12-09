# Between Us (BUS)

Between Us is a private space for emotional check-ins, journaling, guided reflections and relationship conversation practice. It is built with Next.js App Router, React, TypeScript, Tailwind CSS and Supabase. The AI Relationship Simulator uses the OpenAI Responses API on the server.

## Features

- **Daily check-ins:** Record how you feel and revisit previous entries.
- **Private journal:** Write, edit and delete your entries.
- **Guided reflections:** Work through a situation and revisit completed reflections.
- **AI Relationship Simulator:** Practise six situations with Alex, a fictional partner. Choose quiz answers or write your own responses. Conversations last up to five exchanges and can finish earlier. See plain-language relationship indicators, learning feedback and options to try again.

The simulator scenarios are Feeling Ignored, Feeling Anxious, Meeting Your Partner’s Family, Sharing a Win, Dealing with an Ex and Needing Time Alone. These are fictional exercises, not therapy or predictions about a real relationship.

## Requirements

- **Node.js 22 or newer** and npm. The installed Supabase client requires Node 22, even though Next.js itself accepts older versions.
- A Supabase project with Email authentication enabled and the database migrations below applied.
- For the simulator: an OpenAI API project with billing enabled and access to the configured `gpt-5.4-mini` model.

## Run locally

```sh
git clone https://github.com/mirianukeje/BUS.git
cd BUS
npm ci
cp .env.example .env.local
```

Fill in `.env.local` using your development projects, then complete the database and authentication setup below.

```sh
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Restart the server after changing environment variables. Without Supabase configuration you can preview public screens, but sign-in and private features require a configured project.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL. Required for authentication and saved data. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The same project's public publishable key. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only service-role key for the simulator's owned session operations and quota functions. |
| `OPENAI_API_KEY` | Server-only key for a project allowed to create Responses with the configured model. |
| `SIMULATOR_DAILY_BUDGET_CENTS` | Shared daily reservation allowance; defaults to `100`. Each model attempt reserves five cents. |
| `SIMULATOR_DEV_UNLIMITED_STARTS` | Optional local testing flag, default `false`; works only in development. |
| `SIMULATOR_DEV_DAILY_BUDGET_CENTS` | Optional development-only allowance, such as `200` for forty reserved attempts; requires the testing-quota migration. |

The OpenAI and service-role keys must **never** have a `NEXT_PUBLIC_` prefix or appear in browser code. The service-role key bypasses RLS, so simulator server operations also verify ownership. Other BUS features use the signed-in user's Supabase client and RLS. Keep `.env.local` private; Git ignores environment files except the placeholder `.env.example`. Configure real values separately in each deployment environment.

A five-cent reservation is a cost-control allowance, not a measured API price. Failed or ambiguous model requests retain their reservation. With the default shared allowance, the simulator permits twenty attempted calls across all users per UTC day. Production also limits each user to three conversation starts and twenty attempted turns per UTC day, with three seconds between attempts. Raising the shared allowance does not raise that production per-user limit. Development overrides do not affect production.

### Database setup

For a **new development project**, apply these complete SQL files in order through the Supabase SQL Editor, or your established Supabase migration workflow:

1. `supabase/migrations/20261116000100_create_bus_tables.sql`
2. `supabase/migrations/20261116000200_secure_bus_tables.sql`
3. `supabase/migrations/20261116000300_strengthen_validation_and_timestamps.sql`
4. `supabase/migrations/20261205000100_create_reflections.sql`
5. `supabase/migrations/20261208000100_create_relationship_simulator.sql`
6. `supabase/migrations/20261208000200_add_testing_turn_quota.sql`

These create profiles, check-ins, journal entries, reflections, simulator sessions and usage records, plus ownership policies, validation and quota functions. The final migration adds a service-role-only testing function; production continues using the original quota function. Keep RLS and function grants intact.

For an **existing project**, inspect its schema and migration history first. Do not replay applied files, reset the database or repair migration history blindly. Apply only reviewed, missing migrations. The [deployment readiness guide](docs/sprint-4-deployment-readiness.md) explains read-only checks for the earlier BUS tables; the [simulator guide](docs/ai-relationship-simulator.md) covers the additional tables, permissions and quotas. Setting environment variables alone does not install the database schema.

### Email confirmation setup

In Supabase Authentication settings:

1. Enable Email sign-in. Enable email confirmation if you want users to verify their addresses before signing in.
2. Set the Site URL to `http://localhost:3000` for a local-only project. Add `http://localhost:3000/auth/confirm` to allowed redirect URLs.
3. For production, set the Site URL to your production origin and allow its `/auth/confirm` URL. For the current BUS site these are `https://bus-nine-phi.vercel.app` and `https://bus-nine-phi.vercel.app/auth/confirm`. Use environment-appropriate URLs when sharing a project across local and deployed apps.
4. The confirmation email should use Supabase's `{{ .ConfirmationURL }}` link for the existing flow. Signup supplies `/auth/confirm?next=...` as `emailRedirectTo`.

`app/auth/confirm/route.ts` exchanges a PKCE authentication **code** for a cookie-based session, verifies the user and creates their profile. Direct `token_hash` links require a different handler and are not supported by the existing route. Open the confirmation link in the same browser used for signup so the PKCE verifier is available. No profile-creation trigger is needed.

Test signup, confirmation, sign-out and login with your development project. `/account`, `/check-in`, `/journal`, `/reflections` and `/simulator` require authentication. Email delivery and real two-user data isolation must be verified against the intended Supabase project; a passing local build does not establish either.

## Production build

With the intended environment configured:

```sh
npx next build --webpack
npm start
```

Webpack is the verified production build path. `npm run build` uses Next.js's default Turbopack builder. On Vercel, use `npx next build --webpack` as the Build Command and configure the environment variables above in the appropriate environment. Confirm that the target database migrations and authentication URLs are ready before deploying. See the [deployment readiness guide](docs/sprint-4-deployment-readiness.md) for the broader acceptance checklist. No keys should be committed or placed in the README.

## Automated checks

```sh
npm run lint
npx tsc --noEmit --incremental false
node --test scripts/*.test.mjs
npx next build --webpack
```

The tests use mocked API responses and local fixtures; these commands do not send paid OpenAI requests or write hosted Supabase data. SQL tests skip unless the optional local PostgreSQL engine is configured. To run those too, install the pinned test tool outside the repository:

```sh
BUS_SQL_TMP="$(mktemp -d)"
npm install --prefix "$BUS_SQL_TMP" --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.1
BUS_PGLITE_MODULE="$BUS_SQL_TMP/node_modules/@electric-sql/pglite/dist/index.js" node --test scripts/*.test.mjs
```

The temporary engine runs disposable, in-memory PostgreSQL fixtures. It does not require production credentials. Do not count skipped SQL tests as passed. Human browser testing is still needed for mobile layout, keyboard access, email delivery and longer conversations with the live model.

## Code organization

| Location | Responsibility |
| --- | --- |
| `app/` | Pages, shared components, auth actions and route handlers. |
| `app/simulator/` | Guided setup, chat, reminders, relationship indicators and review UI. |
| `app/api/simulator/route.ts` | Authenticated, same-origin request boundary and bounded input handling. |
| `lib/supabase/` | Browser/server clients, configuration and profile creation. |
| `lib/simulator/scenarios.ts`, `contracts.ts`, `input.ts` | Scenario catalogue, shared types, contextual quiz choices and request validation. |
| `lib/simulator/openai.ts` | Server-only Responses API calls, character instructions and structured schema. |
| `lib/simulator/engine.ts` | Evidence checks, deterministic climate transitions, completion and outcomes. |
| `lib/simulator/server.ts` | Owned session persistence, quota reservations and guarded saves. |
| `lib/simulator/experience.ts` | Plain-language copy and safe reminder decisions. |
| `lib/simulator/provider-error.ts`, `validation-error.ts` | Safe error categories and content-free diagnostic codes. |
| `supabase/migrations/` | Versioned schema, RLS and quota functions. |
| `scripts/*.test.mjs` | Behavior, security, UI, SQL and regression tests. |
| `docs/` | Design decisions, verification evidence and deployment guidance. |

Comments explain the important boundaries: ownership checks around service-role access, evidence-backed outcomes, lease/turn guards, quota accounting and reminder races. For detailed simulator setup, privacy, diagnostics and cost assumptions, see [AI Relationship Simulator](docs/ai-relationship-simulator.md).

## About This Project

Between Us is a senior project for the Software Development programme at Brigham Young University–Idaho.

## Favorite Quote

Olaniyi Bello's Favorite Quote:

> "Don't let your children do anything that makes you dislike them."
>
> — Jordan Peterson
