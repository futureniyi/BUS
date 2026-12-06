# Sprint 4 shared acceptance checklist

Owners: Olaniyi (backend/security), Mirian (interface), both (integration). Use two dedicated development accounts and synthetic content. This is a test plan, not evidence of execution or approval for hosted writes. Obtain approval before live fixture creation/deletion; plan cleanup, particularly for immutable reflections. Never record passwords, JWTs, email links or private record content.

Record each run: environment/project, branch/commit, browser/device, tester, date, expected vs actual result and PASS/FAIL/NOT RUN. User-reported earlier reflection persistence, validation and two-user privacy checks are documented in `sprint-3-reflections.md`; combined acceptance is not implied.

## Authentication and routes

- [ ] Signup succeeds; confirmation-required and immediate-session behaviours match configured Auth settings.
- [ ] App-generated confirmation email is delivered; its PKCE callback completes and redirects safely.
- [ ] Correct/incorrect password login produces appropriate results without exposing secrets.
- [ ] Logout clears access. `/account`, `/check-in`, `/journal`, `/reflections` and private reflection detail require sign-in; return paths stay on this app.
- [ ] Expired sessions produce recoverable feedback; another user's content never remains visible after a user switch.
- [ ] Missing/unavailable configuration or Auth network failures are handled; record defects without disabling security.

## Daily Emotional Check-in

- [ ] All eight emotions work with absent, blank and multiline notes; invalid emotion/blank required input is rejected.
- [ ] Save succeeds once, controls disable during pending work, latest result updates and survives reload/login.
- [ ] A server change or empty/error result replaces stale locally saved display while preserving a new draft.
- [ ] A failed or uncertain save retains the draft and advises checking the latest result before retrying.

## Private Journal

- [ ] Create with optional title; multiline content survives save/reload and can be read.
- [ ] Edit and reload; content changes, creation time remains stable, update time advances.
- [ ] Delete requires confirmation; cancel preserves entry; confirmed deletion persists after reload.
- [ ] Required whitespace-only content, title >120 characters and content >10,000 characters are rejected through the app.
- [ ] Refreshed entries/empty results replace stale cards; load error followed by successful recovery displays current server records. Mirian's fix is pending on this backend branch.
- [ ] Pending actions prevent ordinary duplicate operations; failed save/update retains writing and editing context.
- [ ] Create/update/delete remain reported successful when database mutation succeeds but cache invalidation fails (local backend regression covers this; do not inject faults into production).
- [ ] Initial dates are deterministic across server/browser timezones, including near midnight; no hydration warning. Mirian's date fix is pending.

## Guided Reflection

- [ ] Situation/facts/assumptions prompts clearly distinguish observation from interpretation; alternative perspective/next step remain optional.
- [ ] Blank/space/tab/newline required answers are rejected; ordinary multiline text remains valid.
- [ ] Save succeeds; history, detail, reload and sign-in return show the persisted record.
- [ ] History navigation beyond 20 records works with stable ordering; malformed page/IDs and nonexistent details fail safely. Use approved fixtures only.
- [ ] Completed reflections are read-only; no edit/delete capability is promised.
- [ ] Failed/uncertain saves retain answers and avoid automatic retries; failed loading differs from empty history.

## Two-user and anonymous security

- [ ] User A/B can access only their own profile, check-ins, journals and reflections through app and approved API tests.
- [ ] User B cannot read A's reflection detail URL; expect the same 404 as a nonexistent ID.
- [ ] Foreign-owner INSERT and ownership transfer are blocked. Foreign UPDATE/DELETE on original tables cannot affect any rows; absence of an error alone is not proof of access.
- [ ] Anonymous SELECT/INSERT/UPDATE/DELETE cannot access private tables. A publishable key alone is not a user session.
- [ ] Creation-time changes are blocked on original tables; generated reflection columns cannot be supplied by clients; reflection updates/deletes are denied.
- [ ] Current hosted catalog audit and migration ledger evidence are reviewed separately. Admin SQL queries do not prove ordinary-user RLS.

## Usability, integration and preview

- [ ] Check-in -> Journal -> Guided Reflection -> Account navigation works; completed features have accurate dashboard labels.
- [ ] Keyboard users reach labels, controls, save feedback, delete confirmation and recovery links; focus is visible.
- [ ] Mobile/narrow and desktop layouts have readable fields, long/multiline answers and no obstructed controls.
- [ ] Network failure, session expiry and reload cases are checked without losing drafts unexpectedly during in-page recovery. Full reload/navigation can discard unsaved in-memory drafts.
- [ ] Repeat the complete flow on the deployed preview URL with configured Auth redirects and the intended database target.
- [ ] Review final lint/TypeScript/build/local-test results, skipped tests, known limitations and sanitized evidence before delivery.

No browser or hosted tests were executed as part of preparing this checklist.
