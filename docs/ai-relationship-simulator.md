# AI Relationship Simulator

Implemented locally on `feature/ai-relationship-simulator`, based on `origin/main` at `40d1a43`. The original MVP was committed locally as `a18afca` with approval. Subsequent updates add the scenario catalogue, home page and development testing quotas. Feature-branch commits and pushes require explicit approval. No hosted migration, PR, merge or deployment was performed by the agent. Bounded synthetic OpenAI calls were subsequently made during the model-access diagnosis described below. The developer subsequently reported successful application of the simulator SQL in Supabase SQL Editor; the hosted catalog has not been independently inspected.

## Experience and behaviour

Authenticated users visit `/simulator` through the Relationship practice navigation item. Six scenarios each allow up to five user turns with Alex, a fictional partner who is warm and practical, withdraws into work under stress, becomes defensive about reliability, and can take responsibility or remain unwilling to repair. The fixed opening uses no API call.

The scenario selector includes Feeling Ignored, Feeling Anxious, Meeting Your Partner’s Family, Sharing a Win, Dealing with an Ex and Needing Time Alone. Each has its own situation, opening, learning goal, partner context, initial climate and contextual quiz wording. The family-table scenario is a private conversation with the partner after an uncomfortable family dinner; the ex scenario is with the current partner, not the ex.

Users consent before starting, then choose Quiz Mode (six initial options plus accepting a plan or taking a temporary break on later turns, without a correct-answer label) or Custom Response Mode (up to 1,200 characters). Each request includes the earlier conversation, current climate and established character profile. Mode and scenario are fixed per session. Changing the scenario before starting clears the consent checkbox. Quiz options represent engagement, a boundary, self-silencing, avoidance, attack and separation. Custom responses are classified by meaning and context; a respectful pause with a return plan is a boundary rather than avoidance.

The model returns a partner reply, both action classifications, both characters' contributions, a user alternative, a factor outside the user's control, and intent/agreement signals backed by excerpts from the actual messages. A strict JSON schema is followed by independent runtime validation. Quiz classifications must match the selected action. The server computes bounded climate changes from separate user and partner action tables; the model cannot supply scores. Firm boundaries support communication, while Alex's response can still damage trust or increase tension. Polite self-silencing is not automatically rewarded. These are intentionally simple fictional indicators, not validated psychological measurements.

The original six terminal outcomes remain Constructive resolution, Partial repair, Fractured relationship, Relationship breakdown, Healthy separation and Unresolved tension. Sharing a Win uses Shared celebration or Positive connection for supportive outcomes, rather than inventing a conflict that needs repair. A shared server/UI completion rule stops after a grounded mutual agreement with supportive climate, an explicit relationship ending, a temporary pause, boundary disengagement, an ordinary goodbye, or the five-turn maximum. A positive climate without mutual agreement supports partial repair rather than inventing resolution. An ordinary goodbye or pause never establishes a breakup. Actual relationship endings take priority over positive indicators; high trust can coexist with a respectful separation when that ending was genuinely stated.

The final review defaults to a concise summary anchored in a meaningful turn, both characters' contributions, overall tension change, one takeaway and a factor outside the user's control. Turn-by-turn feedback and alternative outcomes are collapsed by default. Exact and near-identical recommendations are suppressed in later turn details, while differently negated or numbered recommendations remain distinct. It also describes alternative paths without promising control over Alex. Delete and replay removes the old conversation and returns to mode selection and consent; replay remains subject to quotas.

## Boundaries and storage

- The page requires a verified Supabase user. Every API request independently verifies the user with `auth.getUser()`. User IDs are derived from that session, never from request data.
- Cookie-authenticated POST requests require a matching Origin and JSON content type. The body is streamed with an 8 KiB limit, independently of Content-Length. Input fields are allowlisted; ownership, state, scores, consent timestamps and prompt versions cannot be supplied by the browser.
- The dedicated server-only module uses a Supabase service-role key for these new tables. Because that key bypasses RLS, every session operation also filters by verified owner. Never expose it to client code or use it for unrelated user queries. Existing check-in, Journal, reflection and authentication implementations are unchanged.
- Authenticated clients have only own, unexpired-session SELECT access. They cannot directly create, update or delete simulator state, inspect usage, or execute quota RPCs. Anonymous clients have no access. Only the server can mutate the new tables or call the two security-invoker RPCs.
- Consent version/time, mode, conversation and climate are stored in `simulator_sessions`. The selected scenario ID is stored inside the existing state JSON; old records without it still mean Feeling Ignored. A session expires after 24 hours and becomes inaccessible. Physical cleanup happens on the next simulator start, so expiry does not promise deletion at precisely 24 hours. Users can explicitly delete through the simulator, including when OpenAI configuration is unavailable. Expired-session cleanup is global and deletes expired simulator content only.
- `simulator_usage` contains only a random reservation ID, user ID, event kind and time; no conversation text. It remains after conversation deletion to prevent quota resets. Both tables cascade when the corresponding Auth user is deleted. The usage ledger currently has no timed purge; index growth should be monitored and a reviewed retention job added if needed. No scheduled job is installed.
- The browser stores only an opaque resume ID in tab-scoped sessionStorage. Conversation text is held in component memory and fetched privately. API responses use `Cache-Control: no-store`. Requests and provider errors are not logged; responses expose only application-owned error messages. React renders all generated text as text.
- OpenAI receives fictional scenario content, the user's submitted response and necessary prior dialogue/actions/climate. Account IDs, email, journals and check-ins are not sent. Earlier influence/outside-control explanations are omitted; brief previous-recommendation excerpts are included so the model can avoid repetition. Users are asked to avoid identifying details; this is not an automatic PII-redaction system.
- Responses requests use `store: false`, no tools and no background mode. This does not mean zero provider retention: review the applicable [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data) for the configured account. User deletion in BUS cannot remove provider abuse-monitoring records.

## Concurrency, failures and limits

In production (and development unless explicitly opted in), `simulator_start` serializes start reservations and permits three starts per user per UTC day. Consent is stored when the server creates the session. Deleting a session does not refund a start.

`simulator_claim` uses a transaction advisory lock, row lock and expected turn number to reserve one turn before contacting OpenAI. It limits each user to twenty attempted calls per UTC day and requires three seconds between attempted calls. A shared daily reservation cap applies across all users and processes connected to this database. Two deployments using this same ledger should use identical budget settings; the application cannot coordinate separate databases or API usage outside BUS.

An opaque reservation token and a 90-second lease identify the worker. The outbound API timeout is 45 seconds; the route's maximum duration is 60 seconds, subject to host support. The final update requires matching owner, session ID, turn number, unexpired session and claim token. A crashed worker's lease expires; a late worker cannot overwrite a replacement claim. Retries require reloading the saved session first in the UI. A lost response after a committed turn is recovered by that reload. Failed attempts clear only their matching claim and never refund quota, because a provider may have charged for an ambiguous request. There are no automatic API retries.

Invalid outputs, refusals, output truncation, provider failures and persistence failures never advance a turn unless a valid update has actually committed. API errors do not expose credentials or provider response bodies. Custom drafts survive failures and same-turn reloads; duplicate UI submission events are also blocked locally.

## Configuration and migration

Retain the existing `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Add server-only values from `.env.example`:

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | API key for an intended OpenAI project with access to the configured model |
| `SUPABASE_SERVICE_ROLE_KEY` | Privileged service-role key for the same Supabase project |
| `SIMULATOR_DAILY_BUDGET_CENTS` | Integer 5–10000, default 100; shared reservation budget in US cents |
| `SIMULATOR_DEV_UNLIMITED_STARTS` | Optional local-development-only flag; exactly `true` relaxes start limits only when `NODE_ENV=development` |
| `SIMULATOR_DEV_DAILY_BUDGET_CENTS` | Optional development-only reservation budget; approved local value 200 ($2 / forty attempts), ignored in production |

Use a restricted OpenAI project key and configure provider project limits as an additional control. No secret has a `NEXT_PUBLIC_` prefix. The configured model is the `gpt-5.4-mini` alias; changing it requires reviewing support for Responses, strict structured outputs, reasoning and the reservation price.

`supabase/migrations/20261208000100_create_relationship_simulator.sql` creates only the simulator tables, policies and two RPCs. The developer reports that applying it through Supabase SQL Editor succeeded; hosted schema/grants have not been independently inspected. Review the intended environment, existing migration ledger and grants before separately approving application; follow the repository's migration-history guidance. No reset, history repair or hosted schema change is part of this implementation. The simulator fails closed if configuration or schema is absent.

Existing shared changes are limited to one navigation item/type with a compact mobile label and horizontal overflow handling, environment placeholders and adding a simulated `service_role BYPASSRLS` role to the two existing SQL-test fixtures, which apply every migration. Mirian's Journal components, dashboard labels, styles and auth flows were not edited. The existing uncommitted `next-env.d.ts` development-type imports were preserved after build generation.

## API usage and estimates

Pricing checked on December 8, 2026: GPT-5.4 mini standard input is $0.75 per million tokens and output is $4.50 per million tokens, per the [model documentation](https://developers.openai.com/api/docs/models/gpt-5.4-mini). No cached-token discount is assumed. Reasoning tokens are included in the output allowance.

A practice uses at most five successful turn calls and can complete earlier; the following estimate describes a full five-call practice. A planning range of 10,000–25,000 aggregate input tokens and 3,000–12,000 aggregate output tokens is approximately **$0.02–$0.08 per practice**, before any tax or other services. This is an estimate, not measured usage; reasoning, reply length and retries affect cost.

Each attempt reserves **$0.05**. The serialized dialogue is capped at 32,000 UTF-8 bytes, and dialogue plus instructions/schema properties at 38,000 bytes, leaving additional framing/schema headroom within a conservative 40,000-token input envelope. Output is limited to 3,000 tokens. At the documented rates, 40,000 input plus 3,000 output costs $0.0435, below the reservation. Maximum-length non-English dialogue through turn five is covered by a test. The default $1 reservation budget permits twenty attempts across all users per UTC day. Five successful calls reserve $0.25; failed attempts consume additional reservations. This ceiling assumes the configured model's current standard rates and only requests through this ledger. Recheck pricing before changing the model or caps. Supabase, hosting and unrelated API usage are excluded.

## Verification

```sh
npm run lint
npx tsc --noEmit --incremental false
npx next build --webpack
BUS_PGLITE_MODULE=/tmp/bus-simulator-test-tools/node_modules/@electric-sql/pglite/dist/index.js node --test scripts/*.test.mjs
```

PGlite was installed only under `/tmp/bus-simulator-test-tools`, using `npm install --prefix /tmp/bus-simulator-test-tools --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.1`. It is an optional test tool, not a project dependency. Without `BUS_PGLITE_MODULE`, SQL tests explicitly skip; do not count them as passes.

Local results: ESLint and TypeScript pass; the Webpack production build passes. The complete suite with isolated PostgreSQL enabled passes **129 tests, zero failures, zero skips**, including the existing 105 tests, 18 scenario/home-page tests and six testing-quota regression tests. New tests exercise actual TypeScript modules and component handlers plus real PostgreSQL permissions/functions in memory. These automated tests make no hosted Supabase or paid model calls.

This evidence does not establish hosted Auth/PostgREST behaviour, real-browser rendering/accessibility, or live model personality consistency. Mocked structured outputs establish orchestration and deterministic scoring rules, not that every future model response will classify custom language correctly or resist every prompt injection.

## Remaining acceptance work

1. Review the diff, privileged server boundary and migration. Configure the intended development environment and obtain separate approval to apply the migration.
2. With fictional fixtures and two development accounts, verify hosted RLS/RPC permissions, same-origin behaviour behind the intended proxy, ownership, resume/delete, and quota concurrency.
3. Continue a paid, bounded model acceptance pass for both modes: early finishes and unresolved five-turn limits, firm boundaries, polite self-silencing, accountability without automatic compliance, persistent separation, prompt injection and non-English responses. Evaluate continuity and classification accuracy; tune against observed failures without hiding partner responsibility.
4. Run real-browser desktop/mobile and keyboard/screen-reader checks, including the added navigation item, loading/failure/reload, auth expiry and full replay flow.
5. Confirm host timeout support, OpenAI account retention settings/project limits and Supabase backup retention. Decide whether to add a scheduled expiry/usage cleanup job. No schedule or deployment is created here.
6. Obtain explicit approval before committing, pushing, creating a PR, merging or deploying.

## First live-turn troubleshooting

The developer reported the original generic “No new turn could be confirmed” message. The failure remains unconfirmed until a new attempt returns the updated error category. Error handling now distinguishes OpenAI billing/spend limits, authentication, permissions, model access, rate limits, network/timeouts, refusals and invalid outputs from Supabase save failures and invalid state transitions. Only fixed application messages are returned; provider messages, keys and dialogue remain private. Claim cleanup failure no longer hides the original failure. Quota is still reserved once and never refunded. Five added regression tests cover these behaviours.

Non-generating live checks confirmed that the key lacks model-read scope (not required by the simulator), and that an empty Responses POST reaches request validation with `missing_required_parameter` for `model`, rather than a missing-scope denial. This establishes access to the Responses endpoint, not paid-model availability or billing. No generation was requested, no private dialogue submitted, and no hosted simulator state was changed by these checks. Restart the development server, reload the current practice, and retry one response to obtain the actionable error if the issue persists.

### Confirmed model-ID access failure

A subsequent minimal model request confirmed HTTP 403 with `model_not_found` for `gpt-5.4-mini-2026-03-17`. The same API key successfully called the `gpt-5.4-mini` alias (HTTP 200, 10 input tokens and 5 output tokens). The simulator now explicitly uses that working alias, without silently falling back to another model family. The alias can track provider updates, so personality/response acceptance should be repeated after material model changes; a dated snapshot can be restored only after verifying project access to it. The classifier now checks `model_not_found` before treating HTTP 403 as a general permission denial, covered by regression tests. No user conversation or hosted simulator state was used in these diagnostics.

After switching to the alias, one live fictional turn through the actual `generateTurn` integration passed strict output validation, quiz-action matching and the engine’s state-transition checks. It used only the built-in fictional opening/quiz option, did not read a private conversation, and did not modify Supabase. The full automated suite remained at 79 passing tests with no failures/skips; lint and TypeScript passed. Browser persistence across all five turns still requires user acceptance.

## Feeling Ignored review: completion and outcome fixes

Root causes were the unverified `separate` enum overriding the whole history, a hard requirement for exactly five turns in the engine/UI/prompt, unchanged quiz choices across turns, and all turn feedback opening by default. The unconditional loop encouraged repeated apologies/promises; feedback ignored previous recommendations.

The fix is limited to simulator contracts, engine, input mapping, partner prompt/schema, server completion guard, local UI/styles, simulator tests and this guide. No dependency, auth, shared navigation, unrelated feature or hosted database change is required for this revision.

New model outputs include each speaker's intent, its actual excerpt, and optional mutual agreement excerpts plus a concrete plan excerpt. The engine verifies speaker attribution, quote/plan presence, current-turn relevance, and explicit rejection. Presentation quotation marks, typographic apostrophes, whitespace and terminal punctuation are normalized without deleting negations or changing words. Redundant evidence attached to a nonterminal intent is ignored. Agreement to revisit a topic after a pause does not mean the original conflict is resolved.

Relationship termination additionally passes a conservative English-language check for a direct ending of the relationship itself. Goodbye, ending a chat, taking space, conditional/negated endings and quoted examples do not meet that requirement. This is deliberately conservative for the initial English scenario, not a universal natural-language intent detector: ambiguous or unsupported phrasing will not trigger a separation outcome. A new `close` action has zero climate delta, so ordinary goodbyes cannot inflate trust or repair as repeated positive actions.

Resolution requires grounded mutual agreement, supportive behaviour by both characters, trust/communication/repair each at least 55 and tension at most 45. Boundary and pause signals take precedence over resolution, so a shared plan merely to resume tomorrow cannot masquerade as substantive repair. There is no mandatory turn minimum. The server rejects turns after completion before reserving quota or calling OpenAI; the UI uses the same rule. Healthy separation requires actual termination evidence, final acceptance, communication of at least 40 and tension at most 60. A clear ending without those conditions yields Relationship breakdown. Severe strain without a clear ending yields Fractured relationship rather than inventing a breakup.

Existing version-1 JSON records remain readable without a migration. Original climate values are preserved and verified against their historical action deltas; old separation labels alone cannot prove a breakup. Old records lacking agreement evidence are conservatively described as partial repair when the indicators support it, rather than inventing a retrospective resolution. A new turn writes the new optional signals into the existing JSON field. New completed records cannot acquire more turns, including when reloaded.

The updated prompt keeps Alex's predefined limitations, avoids repeated apologies/promises, rejects unrealistic demands without punishing normal boundaries, and closes naturally after genuine agreement. Later quiz options allow accepting a plan, finishing the conversation, or pausing instead of repeating the opening request. User and partner bubbles use different alignment, corner treatment and existing cream/green palette; typography remains inherited from BUS.

Added regression coverage includes ordinary goodbyes even with incorrect model labels, explicit/negated/hypothetical endings, temporary pauses, healthy boundary exits, high-trust positive resolution, genuine breakdown and respectful breakup, a partner-initiated ending, turn-two completion, unsupported premature closure, forged or stale evidence/state, legacy records, post-completion API denial before quota, deduplicated feedback, collapsed UI details and speaker bubbles. In this revision 18 tests were added to the previous 79, yielding 97 passing tests with isolated PostgreSQL enabled. Lint, TypeScript and Webpack build passed; no user data was read for these tests.

Bounded live checks used fictional messages only. Accepting a concrete plan with an ordinary goodbye completed at turn two as Constructive resolution. A live temporary-pause response exposed evidence-formatting differences; the captured synthetic response was replayed successfully through the corrected validator as a pause, without another API call. These checks did not modify Supabase. They do not establish all live personality variations or real-browser accessibility; retest the updated flow in a fresh practice after restarting the development server. No commit, push, merge or deployment was performed.

## Quiz choice refresh correction

The first quiz fix still had only an opening set and one shared later-turn set. It did not refresh choices after every answer. Choices now derive deterministically from the entire saved state: each remaining turn has new wording, Alex’s latest action selects the relevant conversational frame, and a preceding user attack adds an opportunity to acknowledge that. An apology, dismissal, withdrawal and concrete compromise produce different follow-ups. Accepting a proposal is offered only after a compromise; otherwise closing words simply end the conversation without inventing an agreement.

Every follow-up option ID contains the turn number and partner-action context. The UI and server call the same function with the server-validated state; the server resolves the exact displayed text and action from that set. IDs from earlier turns, legacy follow-up IDs or forged selections are rejected before quota reservation or a model request. Reloading the same state keeps the same choices; progressing the conversation replaces their wording and IDs and clears the selection. Invalid selections cannot enable the send button. Custom Response Mode is unchanged.

This revision adds four regression tests for per-turn wording/ID changes, contextual follow-ups, stale-ID rejection and UI refresh. The full isolated suite passes 101 tests. There are no added dependencies, AI requests, schema changes or database migrations for choice generation. Restart/reload the local application to pick up the updated client and server together. No commit, push, merge or deployment was performed.

## Local testing without the three-start limit

The local `.env.local` now sets `SIMULATOR_DEV_UNLIMITED_STARTS=true`. Restart with `npm run dev` to activate it. The flag is server-only and defaults to `false` in `.env.example`. It is ignored whenever `NODE_ENV` is not exactly `development`, including a production build/start even if the flag is accidentally present there.

With the override active, the authenticated, consent-checked server records an owned start in `simulator_usage`, then creates the owned session with database-generated consent/version/state defaults. Only the development start path uses these inserts; production still calls the existing atomic `simulator_start` function with its hard-coded three-start limit. No SQL functions, grants, policies or existing records were changed or cleared. A failed development insert may leave a counted start attempt in the ledger, but cannot refund any quota.

The UI displays a development-testing notice instead of claiming that three starts is the active limit. Authentication, ownership, consent, expiry/cleanup, twenty attempted paid turns per user per UTC day, three-second burst spacing and the shared API budget are unchanged. Unlimited starts do not mean unlimited paid turns. If the turn-attempt or shared budget limit is reached, starting another practice will not bypass it.

Set the flag to `false` or remove it and restart to restore the normal local limit. Testing starts remain in the usage ledger and count when returning to normal mode; they are not deleted or refunded. Use a development Supabase project for local testing. No schema migration, hosted data reset or paid API call was needed for this change. Four added tests establish explicit development opt-in, owner-derived inserts/start logging, preservation of paid-turn limits, production enforcement even with the flag present, and the UI notice. The complete suite passes 105 tests.

## Six-scenario catalogue and home page

The expansion keeps the existing relationship engine, evidence-backed early completion, both response modes, contextual choice refresh, concise learning review, replay and privacy/cost controls. New content lives in `lib/simulator/scenarios.ts`; the catalogue is an allowlist, not a source of client-supplied prompts.

| Scenario | Practice focus | Partner limitations |
| --- | --- | --- |
| Feeling Ignored | Reliable contact and mutual expectations | Work overload, defensiveness about reliability |
| Feeling Anxious | Bounded reassurance and asking to be heard | Limited energy, practical fixes instead of listening, no promises of certainty |
| Meeting Your Partner’s Family | Intrusive jokes, family loyalty and support at dinner | Conflict avoidance around family, discomfort with public confrontation |
| Sharing a Win | Recognition, attention and different celebration styles | Distraction and understated enthusiasm, without inventing jealousy or a crisis |
| Dealing with an Ex | Context, privacy and reciprocal boundaries | Defensiveness about autonomy; logistical contact does not prove betrayal |
| Needing Time Alone | Rest, personal space and reconnection | Disappointment about changed plans; space is not itself rejection or separation |

Alex’s base personality stays consistent. Scenario-specific context is appended to the shared server prompt along with only the selected opening and learning goal. Responses to anxious feelings are practice, not diagnosis or therapy; the ex scenario does not encourage surveillance, control or assumptions of cheating. Ending contact with an ex or a relationship with a third party is not treated as ending the current romantic relationship. Permission merely to begin a discussion is not a substantive resolution. Sharing a Win can finish through genuine recognition/celebration without manufacturing conflict.

Starts may include one known `scenario` ID. Turn/load/delete requests cannot change it. New non-default sessions initialise the JSON state with that ID and scenario baseline using a verified-owner update guarded by zero turns and an empty claim, before the session is returned. A failed initialisation is reported as failure, never as a different scenario; the already-counted start is not refunded. The two production RPCs, table schema, RLS and grants are unchanged. Both production starts and the local testing override use this same initialisation step. No database migration or reapplication of the original SQL is needed.

The engine preserves scenario identity on every turn and reconstructs climate from that scenario’s initial values when validating stored state. Old sessions without a scenario ID preserve the original baseline and behaviour. Unknown IDs, a mismatched baseline, cross-scenario option IDs and injected turn-time scenario changes fail validation. Selection requires no model call; all six scenarios fit the same input/output caps and share the same per-user/global limits. Adding scenarios does not multiply daily allowances.

The home page now highlights Daily Check-in, Private Journal, Guided Reflection (including revisiting saved reflections), and the AI Relationship Simulator. Journal’s obsolete IN DEVELOPMENT label is removed. Both signed-in and guest pages show all four tools and six direct scenario links; guests see sign-in guidance and protected routes still require authentication. Deep links such as `/simulator?scenario=meeting-family` validate the scenario and preserve that selection in the authentication return path. Existing BUS typography, colours and responsive card styles are reused; no global stylesheet was changed. Current `origin/main` was fetched and showed no newer home-page/global-style changes from Mirian before editing.

Eighteen added tests cover the six scenarios, both modes, scenario persistence and owner/initial-state guards, prompt separation, positive-win outcomes, ex/alone-time boundary distinctions, legacy state, input/cost bounds, UI selection/consent/reset/resume, home feature cards, guest/auth regression paths and deep links. The full isolated PostgreSQL-enabled suite passes 123 tests; lint, TypeScript and the Webpack build pass. Mocked model output tests do not establish every possible live reply. Real-browser desktop/mobile/accessibility review and longer live conversations remain acceptance work. No commit, push, merge or deployment was performed for this expansion.

Live opening-turn smoke checks subsequently passed for all five new scenarios using only built-in fictional quiz responses. Each model response passed structured-output validation, state advancement and stored-state reconstruction, and stayed in its own scenario. All five correctly continued rather than marking permission to talk as resolution. No saved conversation was read and no Supabase record was changed. These one-turn smoke checks supplement the mocked multi-turn tests; they do not replace full human acceptance for each scenario.

## Forty-attempt development allowance

A read-only count check confirmed the reported turn error was the shared twenty-attempt allowance being exhausted, not a transient model failure. Only `simulator_usage` counts were read; no conversations were inspected or records changed. The developer selected a **$2/day local testing budget**, and `.env.local` now sets `SIMULATOR_DEV_DAILY_BUDGET_CENTS=200`. The existing `SIMULATOR_DAILY_BUDGET_CENTS=100` production setting was not changed. Each attempt still reserves five cents and failures are not refunded.

The old production RPC also hard-codes twenty attempts per user, so a budget change alone cannot unlock testing. The additive migration `supabase/migrations/20261208000200_add_testing_turn_quota.sql` creates `simulator_claim_testing` with service-role-only execution, the same advisory lock/row lease, verified-owner matching, turn checks, three-second cooldown, the existing usage ledger and a bounded shared/per-user daily cap derived from the requested allowance. It does not replace the production function, change RLS/table grants or delete/refund usage. After application to the development project, today's twenty existing attempts count toward forty, leaving up to twenty more reservations if no other attempts occur.

**Activation:** run the complete new migration once in the intended development project's SQL Editor; then restart with `npm run dev`, refresh, and choose Reload practice before retrying. No SQL administration connector or database login is available in this workspace, so this migration is prepared and tested but not applied by the agent. The application key can call existing functions but cannot install this function. Missing migration errors fail closed with a specific setup message, without a model request or an unsafe fallback.

The testing RPC is chosen only when `NODE_ENV=development` and the separate development budget is explicitly configured. Production ignores that setting, retains the original three-start/twenty-user-attempt rules, and continues using the original shared-budget setting and original `simulator_claim`. The local UI shows forty attempts and the $2 cap. Errors now distinguish shared allowance exhaustion, per-user daily quota and the short cooldown; daily errors identify the 00:00 UTC reset rather than suggesting another immediate retry. Original RPC errors are classified with content-free counts when needed.

Six added tests cover the development/production gates, RPC selection and budget parameters, precise error categories, missing-migration handling without paid calls, the forty-attempt UI notice, and isolated PostgreSQL enforcement after twenty existing attempts. PostgreSQL checks also establish that forty is enforced, original reservations remain, cooldown/stale claims consume no new reservations, normal production limits still apply, and anonymous/authenticated users cannot execute the testing function. The full suite passes 129 tests. No new paid API call, commit, push, merge or deployment was performed for this change.
