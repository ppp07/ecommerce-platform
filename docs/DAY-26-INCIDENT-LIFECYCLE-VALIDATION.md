# Day 26: alert, correlation and incident lifecycle validation

Day 25 proved that SOC-Lite detects what APORIA's attackers do. Day 26 asks the next question: does SOC-Lite turn related alerts into an incident an analyst can investigate and manage, and does it leave unrelated activity alone?

Everything ran against the local APORIA production build and a throwaway SOC-Lite stack on localhost (its own MongoDB, its own images, its own ports), with synthetic accounts only. No thresholds were changed, nothing automated was added, and every response stays advisory. Machine-readable results: [`day-26-evidence/results.json`](day-26-evidence/results.json). Tables: [`day-26-evidence/results-summary.md`](day-26-evidence/results-summary.md). Screenshots: `day-26-evidence/0*.png`.

Verdict vocabulary: **PASSED**, **FAILED**, **PARTIALLY VALIDATED**, **NOT SUPPORTED**, **NOT TESTED**. A verdict is computed from named checks, never from an HTTP status alone.

## 1. Executive summary

18 scenarios, 183 checks, run once end to end on a fresh stack (5.0 minutes): **15 PASSED, 3 PARTIALLY VALIDATED, 0 FAILED**, plus 6 items listed as not supported or not tested.

| Area | Result |
|---|---|
| Alert creation, evidence, state changes, history, persistence (L) | PASSED |
| One account's mixed attack becomes one incident (B) | PASSED |
| Unrelated accounts stay separate (C) | PASSED |
| Related authentication alerts correlate; a weak alert alone never does (A) | PASSED |
| Duplicate delivery changes nothing (F) | PASSED |
| Delayed, out-of-order delivery and a real SOC-Lite outage (G1, G2) | PASSED |
| Separate and continuing incidents over time (H1, H2) | PASSED |
| Incident-management authorization, invalid input, duplicates, concurrency (R1, R2, R3) | PASSED |
| Dashboard totals and series agree with stored data (DB) | PASSED |
| Phone layout, long history, empty state (UI); privacy sweep (PV) | PASSED |
| **Two accounts behind one address (D)** | **PARTIALLY VALIDATED: they can share an incident** |
| One account over several addresses (E) | PARTIALLY VALIDATED |
| Complete analyst investigation (W) | PARTIALLY VALIDATED: no incident-level advice |

One real defect was found and fixed in tests (the dashboard hour-boundary flake, section 7). One latent test-ordering bug in Day 25's tests was fixed. Three genuine product limitations are documented, not hidden (D, E, W).

## 2. Existing architecture

**APORIA to SOC-Lite (Days 23-25, unchanged):** a pure event builder, account pseudonyms (`acct-` plus 16 hex digits, never an address), a Postgres outbox, authenticated delivery with retry and fingerprints for duplicate handling, and the Day 25 simulation framework.

**SOC-Lite detection and alerts:** rules scan stored events and create alerts, deduplicated per rule, entity and window. Alert states: `new`, `acknowledged`, `in_progress`, `resolved`, `false_positive`; closing needs a resolution reason; reopening needs a reason; every step is in the alert's history and the audit log.

**SOC-Lite incidents (ADR-0018):** a pure, deterministic planner groups alerts. The actual rules, read from `correlation.py` and confirmed by the scenarios:

| Property | Behaviour |
|---|---|
| Link keys | A shared **source address** (not loopback, unspecified or multicast) **or** a shared **account** (not a generic name such as `root`). Time proximity alone never links; neither does a generic account. |
| Time window | The alerts' time ranges are at most 1 hour apart (gap 0 when they overlap). |
| Core alerts | Severity at least medium and not a weak rule. Weak rules: `events.high_volume`, `ml.anomaly`, `auth.repeated_failed_login`. |
| Starting an incident | A connected group of core alerts qualifies with 2 or more of them, or 1 alert of severity high or above. |
| Supporting alerts | Low or weak alerts join only if related to a core member of a qualifying group. |
| Attaching | A later related alert joins an existing automatic incident unless it is closed. A core alert within 24 hours of a resolution reopens a resolved incident; a closed one is never touched. |
| Reasons | Each alert records its role (`seed`, `related`, `supporting`, `attached`), the shared signals and the time gap. |
| When it runs | On demand through `POST /incidents/correlate` (admin) or `python -m app.cli correlate`; an optional hook after scheduled detection is off in the code defaults (`incident_correlation_enabled`), but SOC-Lite's Compose file and `.env.example` enable it; this lab used on-demand detection and explicit correlation. Lookback 24 hours; at most 500 alerts per incident. |

**Incident lifecycle:** `open` to `investigating` to `contained` to `resolved` to `closed`. Resolving needs structured details; closing needs a note and freezes the record; reopening a resolved incident needs a note; reopening a closed one needs an admin and a note. "Contained" is a label an analyst sets; SOC-Lite contains nothing. Roles: viewers read, analysts manage, admins also correlate and reopen closed incidents.

**Detection lookback:** each rule scans its own window plus 15 minutes of slack; events ingested within the last hour but stamped up to 24 hours ago are also evaluated (late arrivals).

## 3. Alert lifecycle results (scenario L: PASSED, 21 checks)

- Detection created one `ecommerce.checkout_failure_burst` alert for the right rule, severity, count, account and address; the 3 evidence ids each resolve to a stored event from that address.
- Repeated detection runs left one alert with the same count; a detection run does not undo an analyst's state.
- States: new, acknowledged (a second acknowledge is refused, 409), assigned, in progress, resolved only with a reason (422 without one), no illegal jump (409), reopened only with a reason (422 without one).
- History lists every step in order with the acting analyst; the audit log recorded the actions; a viewer got 403 and a stranger 401 on every change.
- After a backend restart the status, assignee, history, count and evidence were unchanged.

Duplicate delivery and re-running detection (also scenario F) never created a second alert.

## 4. Incident correlation results

| ID | Scenario | Verdict | What happened |
|---|---|---|---|
| A | Related authentication alerts | PASSED | Five wrong passwords raise a **low, weak** `auth.repeated_failed_login` alert: no incident. After guessing then a correct sign-in, the failed-login alert grows to medium (10 events) and `auth.success_after_failures` is high: **one incident** of two alerts, severity high, the weak alert as supporting evidence. |
| B | Mixed e-commerce attack | PASSED | Refused admin pages, order probing and manipulated checkouts by one account: three alerts, **one incident** (INC-0001 in the recorded run), 3 alerts, automatic, severity medium, reasons name the shared account; the low checkout alert joined as supporting. No incident existed before correlation ran; running it again changed nothing. |
| C | Unrelated accounts | PASSED | The same attack by two accounts on different addresses: **two incidents**, each with its own three alerts, neither mentioning the other account or address. |
| D | Shared source address | **PARTIALLY VALIDATED** | Two accounts behind one address, each probing admin pages and orders. The four e-commerce alerts stay **per account**. But the address-keyed `access.repeated_denied` alert lists both accounts, and the incident links by address: **one incident holds both accounts**, with the reason shown as the shared address. See section 11. |
| E | One account, two addresses | PARTIALLY VALIDATED | Admin probing from one address, order probing from another, same account: **one incident via the account**, listing both addresses. Account-level grouping works only for alerts that carry the handle. |
| F | Duplicate events | PASSED | 14 re-sent events were all counted as duplicates, none stored twice; alert ids, counts and the incident were identical; correlation afterwards created and attached nothing. |
| G1 | Delayed, out-of-order events | PASSED | Labelled synthetic events delivered newest-first in two batches produced the same alerts and the same incident shape as the same events in order; no incident formed after the partial delivery. Incident times follow the events, not the delivery. |
| G2 | Real SOC-Lite outage | PASSED | With the backend stopped, APORIA answered every attack request normally and a legitimate customer registered and bought something. The events queued; after the backend returned they were delivered (0.45 s drain) and formed the same three alerts and one incident. |
| H1 | Independent incidents | PASSED | The same account attacking again 2 hours later is a **separate** incident (gap beyond the 1 h window); the first was not modified. |
| H2 | Continuation | PASSED | A related core alert shortly after an analyst resolved the incident **reopened** it (4 alerts, active again, in the timeline) instead of creating a duplicate. |

## 5. Incident grouping behaviour (summary)

The grouping keys are the shared address and the shared non-generic account, within a one-hour gap. Consequences, all demonstrated:

- The same account is grouped across addresses (E) and over time up to one hour (H1).
- Different accounts on different addresses are never grouped (C). We do not claim cross-account or distributed-attack correlation.
- Different accounts on the **same** address can be grouped (D).
- Low and weak alerts never start an incident but join one when related (A, B).
- Incident creation is deterministic and idempotent: repeated runs, duplicate events, outages and late events converge on the same incidents (F, G1, G2).

## 6. Analyst workflow results (scenario W: PARTIALLY VALIDATED, 30 checks)

Followed on the mixed-attack incident, with the real SOC-Lite UI:

1. The incident appeared after correlation: open, unassigned, automatic. PASSED
2. The affected account and address are identifiable (in the incident and the UI). PASSED
3. The three alerts are listed with rule, severity and status. PASSED
4. All 9 evidence events the alerts reference are readable and belong to that account's address. PASSED
5. It says why it was created: per alert, the role, the shared signals and the gap ("Shares source IP ... and account ...", "3 s apart"). PASSED
6. Assignment, then open to investigating, then an investigation note, all recorded. PASSED
7. The UI shows the reference, status, severity, the account and address, the three detection names, the reasons, the note, the assignee and the timeline, and says "review before acting; this is not a verdict". No sensitive data. PASSED
8. Closing straight from investigating is refused (409); contained; resolved with structured details; closing needs a note (422 without one); closed with a note and times recorded. PASSED
9. A closed incident is immutable for analysts (edit and note refused); an analyst cannot reopen it (403); an admin needs a reason (422 without one) and then reopens it, clearing the resolution and closure. PASSED
10. State persists across a backend restart. PASSED
11. The timeline holds the whole story in order; the audit log has the lifecycle including the refused reopen. PASSED
12. **Recommended investigation steps: advice exists on every alert, but the incident has none of its own. NOT SUPPORTED at incident level (the reason for the PARTIAL verdict).**

Screenshots: `02-incidents-list.png`, `03-incident-detail-investigating.png`, `04-incident-detail-after-lifecycle.png`.

## 7. Dashboard validation (scenario DB: PASSED, 21 checks) and the hour-boundary flake

Checked against independent counts taken through the API:

- open alerts equal stored alerts that are new, acknowledged or in progress; open incidents equal stored open, investigating or contained incidents (resolved and closed are excluded);
- alerts by severity in the window match the stored alerts one for one; events total matches a paginated count of stored events; the top account's count matches its stored events;
- both time series have 24 ordered, zero-filled hourly points and their totals equal the stored events and per-severity alerts for the same hours;
- mean time to resolve matches the resolved incidents (sample size included);
- alert and incident filters return exactly the matching records;
- three refreshes with no new data are identical;
- each change moves exactly the numbers it should: a new low alert (+1 open, +1 low, +3 events), resolving it (open back, window severity unchanged), two medium alerts and their incident (+2 open, +2 medium, +1 open incident), resolving the incident (open incident count back, resolved sample +1).

**Root cause of the hour-boundary flake (reproduced and fixed).** `tests/integration/test_dashboard.py` fixed `NOW` and `HOUR` at import time, while the server works out the current hour on every request. Any test run that crossed an hour boundary after collection (CI's integration job takes about half an hour) had a test hour one behind the server's and failed `test_events_series_is_24_zero_filled_hours` and `test_alerts_series_stacks_by_severity`. It was a test defect, not a product defect. The fix (SOC-Lite branch `feat/day-26-incident-validation`) computes the hour inside each test and, within 5 seconds of a boundary, waits for it. Reproduced deterministically: running the original file with the import-time hour one hour stale (what a run that crossed a boundary sees) fails with `assert stamps[-1] == HOUR` (server 14:00 against test 13:00); the fixed file passes all 15 dashboard tests.

## 8. End-to-end integration evidence

The path, driven by the real storefront for scenario B: APORIA security action, event (account pseudonym), outbox, authenticated delivery, SOC-Lite ingestion, detection, alert, correlation, incident, analyst investigation, lifecycle. One recorded run (identifiers are from `results.json`; the lab is torn down, so they are evidence of a run, not live links):

| Item | Value |
|---|---|
| Scenario | B (mixed attack) then W (investigation), account `acct-…` on a synthetic address |
| APORIA actions | 3 refused `/admin` requests, 3 requests for another customer's order, 3 checkouts with a manipulated total (all refused by APORIA) |
| SOC-Lite events | 12 (9 attack events plus registration, verification and sign-in), ids in `results.json` |
| Alerts | `ecommerce.admin_access_abuse` medium, `ecommerce.resource_access_probing` medium, `ecommerce.checkout_failure_burst` low |
| Incident | INC-0001, automatic, severity medium, 3 alerts, reasons: shared account and address |
| Lifecycle | open, assigned, investigating, note, contained, resolved, closed, reopened by an admin, investigating |
| Latency | attack end to events visible in SOC-Lite: 2.0 s; one correlation run: 27 ms; after an outage of 28.9 s, queued events drained in 0.45 s |
| Result | PASSED (B), PARTIALLY VALIDATED (W: no incident-level advice) |

Authentication guessing (scenario A) takes about 2.3 minutes because APORIA's own limiter allows 5 sign-in attempts a minute per address.

During the outage (G2) the storefront answered every request normally, including a normal customer's registration and purchase; security events waited in the outbox and were delivered afterwards.

## 9. Security and authorization results

- **R1 PASSED (13 checks):** with a session, a viewer cannot create, edit, assign, change status, note, link or unlink (403 each); with no session every call is 401; an analyst cannot run correlation (403, admin only); viewers can read; none of the refused attempts changed the incident; the audit log recorded the creation.
- **R2 PASSED (19 checks):** invalid ids (non-hex, wrong length, well-formed but missing) are 404 or 422, never 500; malformed or duplicate alert ids, unknown fields, too-short titles, resolving without details are 422; linking an alert already in the incident is 409; an unknown assignee is refused; resolving twice gives 200 then 409 with one resolution in the timeline; two simultaneous resolves by two analysts gave exactly one 200 and one 409; simultaneous edits never returned a server error and left one consistent title and a resolved incident.
- **R3 PASSED (7 checks):** malformed events (no timestamp, bad address, unknown field, disallowed application) are rejected and never become alerts; a bad event beside a good one does not block it; ingest without a key is refused.
- **PV PASSED (6 checks):** across every alert, incident, detail, timeline and stored event produced, no email, password value, token or key; every account is a pseudonym; all events are labelled `environment: test`.
- **Incorrect account correlation:** none found beyond the documented address linking (C, D).
- **Detection regression:** the Day 25 simulation (18 scenarios) and its analyst-UI check pass unchanged on the same stack.

Note on login limits: SOC-Lite's own sign-in limiter returned 429 when the suite signed in through the UI several times a minute; the suite reuses one session instead.

## 10. Test results

APORIA (branch `feat/day-26-incident-lifecycle-validation`): `pnpm lint` clean; `pnpm typecheck` clean; `pnpm test:db` 56 passed; `pnpm test:soc` 6 passed; `pnpm test:journeys` 57 passed, 59 skipped (the real-stack specs of Days 24, 25 and 26 need the throwaway SOC-Lite); `pnpm test:e2e` 127 passed, 5 skipped.

Real stack: `pnpm test:incidents` 18 of 18 passed in one run on a fresh stack (183 checks, 0 failed); `pnpm test:attack` (Day 25) 18 scenarios plus the analyst-UI check passed.

SOC-Lite (branch `feat/day-26-incident-validation`; only `backend/tests/integration/test_dashboard.py` changed): unit tests 1,105 passed (4 min 53 s); integration tests 797 passed in 9 sequential chunks of at most 6 files, each against a freshly started throwaway MongoDB limited to 1.2 GB (61, 120, 125, 134, 90, 104, 93, 59 and 11); `ruff check`, `ruff format --check` (259 files) and `mypy` (258 files) clean; frontend `tsc`, `eslint` and `prettier --check` clean; `vitest` 770 tests in 50 files passed; `npm run build` succeeded. The integration suite is chunked because the Docker VM (about 4 GB) is killed when one MongoDB serves the whole suite; no test was skipped or weakened. These suites cover detection, alert workflow, incident correlation, incident API and auto-grouping, the dashboard and ingestion.

## 11. Known limitations and architectural gaps

1. **Shared address merges accounts (D).** Incidents link by a shared address or a shared account. An address-keyed alert (`access.repeated_denied`) names every account behind the address, and the grouping reason is the address. Two unrelated customers behind one office or carrier NAT can therefore share an incident when both have qualifying alerts. The e-commerce alerts themselves stay per account, and the reason is shown, so an analyst can see it and unlink an alert (a supported action). **This refines the Day 25 statement that the e-commerce rules never combine accounts: that is true for alerts, not for incidents.**
2. **Account grouping needs the handle (E).** Alerts keyed on an address alone join an account's incident only through a shared address.
3. **No incident-level advice (W).** Recommended steps live on each alert.
4. **Incident titles name the address** ("Activity from 10.x: 3 related alert(s)") even when one account is the common thread; the account is shown directly below.
5. **Correlation is on demand by default.** The automatic hook after scheduled detection is an operator setting that is off; nobody is paged by default.
6. Distributed and cross-account attacks are not correlated and are not claimed (Day 25 L1 and V3 remain as documented).
7. Alerts older than 24 hours are outside the correlation lookback.
8. The test lab calls `POST /incidents/correlate` explicitly; scenario timings exclude the wait for a scheduled run (60 s by default when the hook is on).

Items not covered by the suite: X1 incident-level advice (NOT SUPPORTED), X2 account-scoped incidents behind NAT (NOT SUPPORTED), X3 cross-account correlation (NOT SUPPORTED), X4 automatic post-detection correlation (NOT TESTED; SOC-Lite's own integration tests cover the hook), X5 alert-level concurrency (NOT TESTED; SOC-Lite's race tests cover it), X6 alerts more than 24 hours apart (NOT TESTED).

## 12. Recommendations for Day 27

1. Decide the policy for shared addresses: when two alerts each carry a different account handle, require the account (not just the address) to link them, or mark an address-only link as weaker and say so in the reason. Keep address-only linking for alerts with no account.
2. Give incidents their own recommended-steps text (derived from the highest-severity rule) and an account-first title.
3. Surface `environment: test` and the synthetic label in the events and alerts lists so test activity is obvious to an analyst.
4. Decide whether automatic correlation should be on in the demonstration stack, and test it end to end with a short interval.
5. Consider enabling the account-level long-horizon sign-in rule for the spread-over-addresses case (Day 25 L1), with a plan for its false-positive rate.
6. Keep the dashboard-time test pattern (clock taken inside the test) for any other time-based tests.

## Scenario catalogue

| ID | Group | Scenario | Real or synthetic |
|---|---|---|---|
| A | Correlation | guessing then a correct sign-in; weak alert alone | real storefront |
| B | Correlation | mixed attack by one account | real storefront |
| C | Correlation | two unrelated attackers | real storefront |
| D | Correlation | two accounts behind one address | real storefront |
| E | Correlation | one account on two addresses | real storefront |
| F | Correlation | duplicate delivery (re-queued outbox) | real storefront |
| G1 | Correlation | delayed and out-of-order events | **labelled synthetic** (`[SYNTHETIC …]`) |
| G2 | Correlation | SOC-Lite outage and recovery | real storefront, real container stop and start |
| H1 | Correlation | separate incidents hours apart | labelled synthetic |
| H2 | Correlation | continuation and reopen | labelled synthetic |
| L | Alert lifecycle | creation, evidence, states, history, persistence | labelled synthetic |
| W | Analyst workflow | the full investigation with the UI | real (continues B) |
| R1-R3 | Security | authorization, invalid input, concurrency, malformed evidence | API |
| DB | Dashboard | totals, series, filters, deltas | labelled synthetic plus stored data |
| UI | Analyst UI | phone width, 60-note history, empty filter | UI |
| PV | Security | privacy sweep | everything produced |

Synthetic events exist only where time cannot be controlled through the real app (old timestamps) or a precise alert is needed; each says `SYNTHETIC` in its description, uses an `acct-` handle APORIA could not have issued, and goes through SOC-Lite's real ingestion and validation. Admin and resource-probing events use category `web`, as APORIA's real events do (the rules read that category).

## Reproduction

1. Build SOC-Lite's backend under a private tag: `docker build -t aporia-d26-backend:test ~/Projects/soc-lite/backend`.
2. Start the throwaway stack (own compose project, own Mongo, generated secrets in a mode 600 directory, never printed):
   `LAB=/tmp/aporia-d26 PROJECT=aporia-d26-e2e FRONTEND_PORT=18093 IMAGE=aporia-d26-backend:test scripts/soc-lab/stack.sh up`
3. Build APORIA and start it by hand on port 3100 with `SOC_LITE_URL=http://127.0.0.1:18093`, `SOC_LITE_API_KEY` from `$LAB/ingest.key`, `SOC_LITE_ENV=test`, `CRON_SECRET` from `$LAB/cron.secret`, `EMAIL_OUTBOX=1` (as in `docs/DAY-24-DETECTION-VALIDATION.md`).
4. Run (never together with Playwright's own web server on port 3100):
   `PW_INCIDENT_LAB=1 PW_ORIGIN=http://localhost:3100 SOC_E2E_URL=http://127.0.0.1:18093 SOC_E2E_ADMIN_USER=labadmin SOC_E2E_ADMIN_FILE=$LAB/admin.pw SOC_E2E_KEY_FILE=$LAB/ingest.key SOC_E2E_CRON_FILE=$LAB/cron.secret SOC_E2E_ENV_FILE=$LAB/stack.env SOC_E2E_DIR=$HOME/Projects/soc-lite SOC_E2E_PROJECT=aporia-d26-e2e pnpm test:incidents`
   then `pnpm incident:report`. Select scenarios with `INCIDENT_ONLY=B,W` (W and F need B in the same run).
5. Tear down only your own: stop the APORIA server by PID, `LAB=... PROJECT=... scripts/soc-lab/stack.sh down`, `docker rmi aporia-d26-backend:test`.
