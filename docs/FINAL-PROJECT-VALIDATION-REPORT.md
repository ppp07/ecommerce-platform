# APORIA + SOC-Lite: final project validation report (Day 27)

Validated on 2026-12-11 against the merged `main` of both repositories (APORIA `a1fd960`, SOC-Lite `9825730`; Days 23 to 26
are all ancestors of both). Every result below was produced in this milestone on a freshly created, isolated stack with
synthetic data, not copied from earlier reports. Where this report reuses a number from an earlier day it says so.

Evidence: `docs/final-evidence/` (screenshots `01` to `13`, `attack-results.json`, `attack-summary.md`,
`attack-scenario-records.md`, `incident-results.json`, `demo-results.json`). How to present it: `docs/FINAL-DEMO-SCRIPT.md`.

## 1. Executive summary

APORIA is an India-first INR e-commerce storefront. SOC-Lite is a small security-monitoring platform (ingestion, detection,
alerts, incidents, analyst dashboard). Together they form a closed loop: a real storefront reports security-relevant
behaviour to a separate monitoring system, which detects abuse, raises alerts, groups related alerts into incidents and gives
an analyst a workflow to investigate and close them, without ever receiving a password, token, email address or request body.

Result of the final validation:

- **Clean-environment integration works.** A fresh Compose project (own network, volumes, credentials) accepts authenticated
  events from the real storefront, stores them, detects abuse, correlates an incident and lets an analyst complete the whole
  lifecycle in the real UI. A wrong ingestion key is refused (401).
- **Customer and administrator journeys pass** (register, verify, sign in, browse, cart, wishlist, test checkout, order
  history, sign out and in again; admin sign-in, product create/publish, stock, order fulfilment).
- **Attack validation, 18 scenarios on the merged system: 13 DETECTED, 1 BLOCKED BY APPLICATION (V3), 1 NOT DETECTED (L1),
  3 CLEAN (benign), plus 5 catalogued as NOT TESTED.** Identical to Day 25, so there is no regression.
- **Incident lifecycle, 18 scenarios, 183 checks: 15 PASSED, 3 PARTIALLY VALIDATED, 0 failed.** The three partial results are
  documented limitations, not failures (section 18).
- **Resilience:** with SOC-Lite stopped, customers keep working; events queue in the Postgres outbox, are delivered after the
  restart, stay idempotent and produce the same alerts and incident as an uninterrupted run; incident state survives a backend
  restart.
- **Privacy:** no email, password, token or key was found in any event, alert, incident, log, screenshot or result file
  (section 16).
- **Regression:** all suites in both repositories pass (section 17).

Honest bottom line: the system does what it claims and no more. It detects the seven e-commerce abuse patterns it was built
for, plus the existing authentication and access rules, and it explains its reasoning. It does not block anyone, does not
catch low-and-slow attacks spread over many addresses, and does not claim to catch coordinated cross-account campaigns.

## 2. Project objectives

1. Build a realistic storefront that is secure by construction (server-side authorization, rate limiting, audit trail).
2. Build an independent monitoring platform and integrate it **without coupling**: the store must keep working when
   monitoring is down, and monitoring must never learn customer personal data.
3. Define a precise security-event catalogue and detection rules for e-commerce abuse, with explainable thresholds.
4. Validate the detection with controlled, safe attacks, and classify every outcome honestly, including misses.
5. Provide an analyst workflow: alerts, incidents, ownership, notes, audit trail, lifecycle.
6. Make all of it reproducible by another developer from the documentation.

Out of scope by design: real payments, real email, automated blocking or any destructive response, cloud deployment.

## 3. APORIA architecture

- **Next.js 16.5.1** (App Router, Turbopack, React 19, TypeScript), server components and server actions; a proxy
  (middleware) gates `/admin` and returns 404 to anonymous callers.
- **Prisma 7 on PostgreSQL (Neon)** for catalogue, customers, carts, wishlists, orders, inventory, audit log and the
  `security_event_outbox` table. **Better Auth** for registration, sessions, email verification and password reset.
- Customer features: catalogue and product pages, cart, wishlist, address, test checkout (no payment), order history,
  cancellation. Admin: dashboard, product management, stock, order management with a guarded state machine, audit.
- Authorization is enforced on the server in every action and page; customer calls to admin actions and to another
  customer's order are refused (404 or permission error) and reported as security events.
- Details: `docs/ARCHITECTURE.md`, `AUTH.md`, `SHOPPING.md`, `ORDERS.md`, `ADMIN.md`, `SECURITY.md`.

## 4. SOC-Lite architecture

- **FastAPI** backend, **MongoDB** storage, **React + TypeScript** analyst UI (the "Editorial Intelligence" design), served
  by an nginx frontend that proxies `/api`. Docker Compose: `mongo` (internal network only, no published port), `backend`,
  `frontend` (published on loopback).
- Modules: ingestion (API-key authenticated, per-source allow-lists), normalization and storage, detection engine (22 rules,
  windowed with slack and a late-arrival path), alerts, incident auto-grouping (ADR-0018), simulated response playbooks,
  audit log, users with roles viewer, analyst, admin.
- Details: `soc-lite/docs/architecture.md`, `api.md`, `security.md`, `frontend.md`, `adr/0010`, `adr/0018`.

## 5. Integration architecture and data flow

```
 customer/attacker -> APORIA (Next.js) --(security action)--> buildSecurityEvent (pure, allow-listed, redacted)
                                                                  |
                                              reportSecurityEvent (fail-open: never blocks the request)
                                                                  v
                                      Postgres outbox  security_event_outbox  (PENDING -> SENT | DEAD)
                                                                  |  flushed in next/after(); drain route for retries
                                                                  v   POST /api/v1/ingest/events  (X-API-Key)
                          SOC-Lite ingestion -> normalized events (Mongo) -> detection engine -> alerts
                                                                                    |  correlation (on demand / schedule)
                                                                                    v
                                                                 incidents -> analyst UI (alerts, incidents, dashboard)
```

- **Durable:** an event is written to the outbox in the same process that handled the action, then delivered with retries
  and back-off; partially accepted batches quarantine rejected events and retry failed ones.
- **Idempotent:** a stable event id makes re-delivery harmless (verified: duplicate delivery inflated no alert).
- **Source identity:** one SOC-Lite source (`kind generic_http`, allowed apps `aporia-web` and `aporia-admin`), one key, a
  client address taken only from `x-forwarded-for` or `x-real-ip`.
- **Privacy:** accounts are `acct-<16 hex>` keyed HMAC handles; metadata is allow-listed. See section 7 and 16.
- Details: `docs/SOC-LITE-INTEGRATION.md`, `soc-lite/docs/ecommerce-integration-contract.md`.

## 6. Technology stack

| Layer | APORIA | SOC-Lite |
|---|---|---|
| Runtime | Node.js, Next.js 16.5.1, React 19, TypeScript | Python (FastAPI), Node build for the UI |
| Data | PostgreSQL on Neon, Prisma 7 | MongoDB 8 |
| Auth | Better Auth, server-side RBAC | JWT sessions, roles viewer/analyst/admin, API keys for ingestion |
| UI | Tailwind CSS 4 design system | React + TypeScript, Vite, Editorial Intelligence theme |
| Tests | Playwright (journeys, desktop, mobile, db projects), tsx scripts | pytest (unit, integration), vitest, ruff, mypy, prettier |
| Packaging | pnpm | Docker Compose, gitleaks in CI |

## 7. Security event catalogue

Produced by APORIA (source of truth: `docs/SOC-LITE-INTEGRATION.md` section 4.2). Severity in brackets.

| Event | Category | Raised when |
|---|---|---|
| `login` | authentication | every sign-in: success (info), failure (low) |
| `account_registered`, `email_verified` | other | registration; verified email (at most the email domain is kept) |
| `email_verification_failed`, `password_reset_requested`, `password_reset_completed`, `password_reset_failed` | other | the matching flows |
| `auth_rate_limited` | web (medium) | the sign-in limiter (5 per minute per address) answers 429 |
| `admin_access_denied`, `admin_action_denied` | web (medium) | a signed-in non-staff user requests an admin page or action |
| `customer_resource_access_denied` | web (medium) | a customer requests another customer's record |
| `admin_action` | system (info to medium) | privileged changes after they commit (product, stock, order status) |
| `checkout_failed` | other (low) | a checkout is refused (stale price or total) |
| `checkout_flagged` | other (medium) | 3 failures in 10 minutes (`repeated_failures`), or a first order of at least INR 50,000 from an account under 15 minutes old (`new_account_high_value`) |
| `inventory_manipulation_attempt` | other (medium) | impossible cart quantities |
| `order_transition_rejected` | other (low/medium) | an illegal or replayed order-status change |
| `integration_check` | system | `pnpm soc:check` |

**Which customer and admin activities are instrumented** (observed in this run; the rest is deliberate silence):

| Activity | Event? |
|---|---|
| Register; verify email | yes: `account_registered`, `email_verified` |
| Sign in (success / wrong password) / sign in repeatedly too fast | yes: `login` info / low; `auth_rate_limited` |
| Password reset request, completion, failure | yes |
| Browse catalogue and product pages; search | **no** (not security-relevant) |
| Add to cart, change quantity, remove | **no**, except impossible quantities: `inventory_manipulation_attempt` |
| Wishlist add/remove | **no** |
| Successful test checkout; order history; viewing own orders; sign out | **no** (volume, no security signal) |
| Refused or tampered checkout | yes: `checkout_failed` (+ `checkout_flagged`) |
| Own-order cancellation | no; a replayed or illegal change: `order_transition_rejected` |
| Admin sign-in | yes: `login` |
| Admin product, stock and order-status changes | yes: `admin_action` (stored; no rule reads it, see T1) |
| Customer on an admin page or action; on another customer's order | yes: the three denial events |
| Anonymous request to an admin URL | **no**: stopped at the proxy before the application (V3) |
| Coupons, payments, session anomalies | not implemented, so no events |

## 8. Detection rules and thresholds (unchanged since Day 24)

Seven e-commerce rules, all enabled, per account when a handle exists, else per address:

| Rule | Window | Tiers (events) | Reads |
|---|---|---|---|
| `ecommerce.checkout_failure_burst` | 600 s | 3 low, 6 medium, 12 high | `checkout_failed` |
| `ecommerce.checkout_flagged` | 1800 s | 1 medium, 3 high | `checkout_flagged` except `repeated_failures` (avoids double counting) |
| `ecommerce.inventory_manipulation` | | 2 low, 5 medium, 15 high | `inventory_manipulation_attempt` |
| `ecommerce.order_transition_abuse` | | 3 low, 6 medium, 15 high | `order_transition_rejected` |
| `ecommerce.admin_access_abuse` | | 3 medium, 10 high | `admin_access_denied`, `admin_action_denied` |
| `ecommerce.resource_access_probing` | | 3 medium, 10 high | `customer_resource_access_denied` |
| `ecommerce.auth_rate_limit_abuse` | | 3 low, 10 medium, 30 high | `auth_rate_limited` (per address) |

Existing rules also exercised: `auth.repeated_failed_login` (300 s, 5 low / 10 medium, per address), `auth.brute_force`,
`auth.success_after_failures` (600 s, 10 high / 30 critical), `auth.multiple_source_ips` (3 medium / 6 high),
`access.repeated_denied` (300 s, 10 low / 30 medium / 100 high, per address), `events.high_volume`. Long-horizon and geo rules
are off by default. No threshold was changed in Days 25 to 27. Matrix and false-positive analysis:
`soc-lite/docs/ecommerce-detection-coverage.md`.

## 9. Controlled attack simulation methodology

- The attacker is a script driving the **real storefront** through Playwright: real requests, real responses, real outbox,
  real ingestion. Direct ingestion is used only for events labelled `[SYNTHETIC ...]` where real traffic cannot reproduce a
  condition (delayed and out-of-order delivery, long gaps).
- Every account, address (`10.x.x.x`), product and order is synthetic and deleted afterwards. A hard cap of 60 requests per
  scenario and a 100 ms minimum gap keep it a test, not a load.
- Each scenario states what it expects **before** running, checks APORIA's own controls (status codes, unchanged stock,
  unchanged roles, no order from a refused checkout), then asks SOC-Lite what it saw. **An HTTP error alone is never counted as
  detection**: a scenario is DETECTED only if the expected alert exists, names the right account, and its evidence events
  match. Benign scenarios (N1 to N3) must produce no alert.
- Not tested, and why (T1 to T5): abusive administrator (no rule reads `audit_action`), payment fraud and coupons (do not
  exist), session hijack and impossible travel (no events, geo off), coordinated multi-account attack (no correlation), denial
  of service and real account takeover (out of scope).

## 10. Detection results

Run `d25-mxiztxw5` on the merged system (full per-scenario record, with alert IDs and incident IDs, in
`docs/final-evidence/attack-scenario-records.md`). Latency is delivery plus one on-demand detection run.

| ID | Scenario | Alert(s) | Severity | Latency | Verdict |
|---|---|---|---|---|---|
| A1 | wrong passwords until rate limited | `ecommerce.auth_rate_limit_abuse` x7, `auth.repeated_failed_login` x5 | low | 1.0 s | DETECTED |
| A2 | guessing, then a correct sign-in | `auth.success_after_failures` x11, `auth.repeated_failed_login` x10 | high, medium | 0.2 s | DETECTED |
| B1 | customer probes `/admin` x10 | `ecommerce.admin_access_abuse` x10, `access.repeated_denied` x10 | high, low | 3.2 s | DETECTED |
| B2 | forged admin stock change x3 | `ecommerce.admin_access_abuse` | medium | 0.4 s | DETECTED |
| C1 | another customer's order x3 | `ecommerce.resource_access_probing` | medium | 0.4 s | DETECTED |
| D1 | repeated refused checkouts | `ecommerce.checkout_failure_burst` | low | 2.1 s | DETECTED |
| D2 | large first order, new account | `ecommerce.checkout_flagged` | medium | 0.2 s | DETECTED |
| E1 | impossible cart quantities | `ecommerce.inventory_manipulation` x5 | medium | 2.0 s | DETECTED |
| F1 | replayed cancellation | `ecommerce.order_transition_abuse` | low | 0.4 s | DETECTED |
| G1 | mixed attack + bystander + duplicate delivery | admin, resource, checkout alerts; one incident of 3 alerts | medium, medium, low | 2.1 s | DETECTED |
| V1 | one account, several addresses | `ecommerce.checkout_failure_burst` x6, `auth.multiple_source_ips` | medium | 1.0 s | DETECTED |
| V2 | several accounts, one address | `auth.repeated_failed_login` x5 (names the address) | low | 1.0 s | DETECTED |
| V3 | anonymous admin scan | none | n/a | n/a | **BLOCKED BY APPLICATION** |
| L1 | failed sign-ins over several addresses | none | n/a | n/a | **NOT DETECTED** |
| S1 | delayed, out-of-order, duplicate (synthetic) | `ecommerce.checkout_failure_burst` | low | 0.2 s | DETECTED |
| N1, N2, N3 | benign shopping, typo, valid cancel, valid stock change | none | n/a | n/a | CLEAN |

Latency with the default 15 s detection schedule (Day 25): 1.1, 15.4 and 14.4 s. All numbers here are loopback on one
machine; they show the pipeline is fast, not what a network will add.

Scenarios requested by this milestone and where they are covered: repeated failed authentication (A1, A2), rate limiting
(A1), unauthorized admin access (B1, B2), resource probing (C1), repeated checkout failures (D1), suspicious checkout (D2),
inventory manipulation (E1), invalid order transitions (F1), mixed attack (G1 and the final demo), duplicate delivery (G1, F in
the incident suite, S1), delayed and out-of-order delivery (S1, G1 of the incident suite), one account across several
addresses (V1), several accounts on one address (V2).

## 11. Alert lifecycle

States `new`, `acknowledged`, `in_progress`, `resolved`, `false_positive`; reopen is explicit. Each change is recorded with
actor and time in the alert's history and in the audit log. Roles: viewers read; analysts act; admins also manage users and
correlation. Every alert carries a title in plain language, severity and the reason for that severity, a time window, the
evidence events (readable), the pseudonymous account and address, and an advisory next step. Verified in Day 26 scenario L (21
checks) and live in the final demo (acknowledge through the UI: "Alert acknowledged.").

## 12. Incident correlation

Alerts are linked when they share a usable source address or a non-generic account and their time ranges are within one hour.
A group qualifies with at least two *core* alerts (severity at least medium, not a weak rule) or one high alert; low or weak
alerts join if related ("supporting"). Existing automatic incidents absorb new related alerts unless closed; a core alert
within 24 hours of resolution reopens; closed incidents are never touched. Every membership records its reason (role,
signals, time gap), which the UI shows under "Why these alerts are grouped". Correlation is advisory, runs on demand
(`POST /incidents/correlate`, admin) or after scheduled detection (an operator setting: off in the code defaults, on in SOC-Lite's Compose file and `.env.example`; this validation used on-demand detection).

Observed in the final demo: the mixed attack by one account produced `INC-0001`, severity medium, three alerts, one account,
one address; the bystander (one typo, low alert threshold not reached) and the normal shopper raised nothing and are absent.
Day 26 covered unrelated accounts staying separate (C), one account over two addresses (E), a later attack becoming a separate
incident (H1) and continuation reopening (H2).

## 13. Analyst investigation workflow

Events (what happened) -> Alerts (what the rules concluded, with evidence) -> Incident (why these belong together) ->
Manage: assign, add notes, change status. Statuses: `open` -> `investigating` -> `contained` -> `resolved` -> `closed`.
Resolving needs a resolution type and a summary (at least 10 characters); closing needs a note and freezes the record for
analysts; reopening a resolved incident needs a reason; reopening a closed one needs an admin and a reason. "Contained" is a
label: SOC-Lite changes nothing outside itself ("Simulated response"). The final demo drove all of this through the real UI
(screenshots 05 to 08) and verified the timeline, the audit entries (at least six) and persistence across a backend restart.

## 14. Resilience and recovery

| Check | Evidence |
|---|---|
| SOC-Lite stopped during activity; customers unaffected | Day 26 `G2` (39.9 s): sign-ins, checkouts and attacks continue to succeed |
| Events accumulate durably | outbox rows stay `PENDING`; none lost |
| SOC-Lite restarted; queue delivered | `drain` route delivers; outbox returns to zero PENDING/DEAD |
| Idempotent duplicates | `F` and `G1`: re-sent events create no extra alerts or incidents |
| Alerts and incident after recovery | the late events form the same incident as in-order delivery |
| Backend restart keeps incident state | final demo test 3: status, assignee, three alerts, timeline intact |
| Wrong credentials | ingestion with a wrong or missing key: 401; `pnpm soc:check` reports `auth_rejected`; no real key used anywhere |
| Malformed evidence | rejected at ingestion, never becomes an alert (R3) |

## 15. Dashboard analytics

Audited in the final demo (screenshots 09 to 13) and Day 26 scenarios DB and UI: events page with filters (time range,
application, address, method, status, path, host, username) and an empty state; alerts list and detail; incidents list and
detail with controls; detection rules page listing all seven e-commerce rules; dashboard with events per minute, open alerts,
critical alerts, open incidents, time to resolve, events per hour, alerts per hour, alerts by severity, top source addresses and
users, recent alerts, recent incidents. In the clean demo the dashboard read **3 open alerts, 0 critical, 1 open incident,
2 medium + 1 low**, equal to the independent API counts (3 alerts, 1 incident); the phone layout (390 px) has no horizontal
scroll. Honest notes: "Time to resolve" shows *Unavailable* until something is resolved in the window; the top-bar "Last 24
hours" control is a disabled placeholder ("not available yet") and the dashboard has no time-range selector, while the Events
page filter works; the **Events per hour** chart looked flat in the clean demo even though its caption says "Peak 19 events at
13:00 UTC", (the figures on the page and the API counts agree; the likely cause is that all 19 events fall in the last hour bucket of a 24-hour axis, so the line is a single point near the right edge. I did not investigate the chart code; reported here, not redesigned). Demo data was clean: every event in the stack was from `aporia-web` or `aporia-admin`.

## 16. Security and privacy validation

| Check | Result |
|---|---|
| Passwords, tokens, cookies, API keys in event payloads, alerts, incidents, timelines | none (Day 25 privacy checks, Day 26 scenario PV with 6 checks, and the final demo's scan of stored events and of the alert and incident pages) |
| Emails in events and alert details | none; accounts are `acct-<16 hex>` |
| Secrets in APORIA and SOC-Lite logs | none: the generated ingestion key, cron secret, admin password, Mongo passwords and JWT secret were each searched for verbatim in both server logs and the container logs: 0 hits |
| Secrets, emails, bearer/session tokens in evidence | 0 hits in `docs/final-evidence/*.json`, `*.md`; screenshots show only `10.x` addresses, handles and `labadmin` |
| Server-side authorization | Day 26 R1: viewers read, analysts manage, only admins correlate, anonymous callers do nothing; customer calls to admin actions refused (B2) |
| Privilege escalation | none: B1 and B2 leave the account role unchanged and stock unchanged |
| Unauthorized incident operations | refused: analyst cannot reopen a closed incident (403), closed incidents are immutable for analysts (409) |
| Unintended inventory or order modification | none: control checks in D1, E1, F1 (stock unchanged, no order from refused checkout, stock restored once) |
| Production database | never used; APORIA suites use the repository's test database configuration, SOC-Lite a throwaway Mongo |
| MongoDB exposure | `mongo` container has no published port (`27017/tcp` only inside the isolated, internal network); SOC-Lite UI bound to `127.0.0.1` |
| Docker hygiene | only the `aporia-d27-*` project, image tag and one throwaway Mongo were created and removed; the user's `soc-lite-*` containers and images were never touched |
| Automated blocking | none by design |

## 17. Test coverage and results

APORIA (branch `feat/day-27-final-validation`):

| Suite | Result |
|---|---|
| `pnpm lint` | clean |
| `pnpm typecheck` | clean |
| `pnpm build` (production) | success (needs `BETTER_AUTH_SECRET` in the build environment; any throwaway value) |
| `pnpm test:db` | 56 passed |
| `pnpm test:soc` (mock receiver, event contract) | 6 passed |
| `pnpm test:journeys` | 57 passed, 63 skipped (lab-only suites: Day 25 and 26 and the final demo, run separately below) |
| `pnpm test:e2e` (desktop + mobile) | 127 passed, 5 skipped (as before) |
| Day 25 attack simulation (lab) | 18 passed (scenario outcomes in section 10) |
| Day 26 incident lifecycle (lab) | 18 passed, 183 checks |
| Final demo (lab, fresh stack, run from the documented commands) | 4 passed |
| Day 25 analyst-UI check (`attack-ui-analyst`) | covered by the final demo UI tests; not re-run, to avoid overwriting Day 25 screenshots |

The 5 skipped e2e tests and the lab-only suites are skipped by design (they need a stack or a flag), not weakened.

SOC-Lite (`main`, no changes in this milestone):

| Suite | Result |
|---|---|
| Backend unit | 1,105 passed (about 4.7 min) |
| Backend integration (sequential chunks of 6 files, fresh Mongo per chunk, memory-bounded) | 797 passed in 9 chunks (61, 120, 125, 134, 90, 104, 93, 59, 11); no failures |
| `ruff check`, `ruff format --check`, `mypy app tests` | all clean (ruff: all checks passed, 259 files formatted; mypy: no issues in 258 source files) |
| Frontend `typecheck`, `lint`, `format:check`, `test`, `build` | all exit 0; vitest 770 tests in 50 files passed; production build succeeded |
| Collector, Docker/Compose validation | collector: ruff, format, mypy clean; 1,228 unit and process tests passed; 57 contract tests (real backend code and MongoDB, `SOC_CONTRACT_REQUIRED=1`) passed. Docker: `docker compose config` valid; backend and frontend images build. Secret scan: see section 16 (the CI gitleaks job was not run locally) |

## 18. Known limitations (retained, not fixed)

1. **L1**: failed sign-ins spread over several addresses evade the per-address threshold (`auth.repeated_failed_login`).
   Mitigation in the application: the per-address limiter. Not detected by SOC-Lite.
2. **V3**: anonymous scans of `/admin` are answered 404 by the proxy before the application runs, so nothing is reported.
3. **Shared-address correlation**: incidents link by shared address *or* account, so unrelated accounts behind one NAT address
   can share an incident (Day 26 D). `access.repeated_denied` and `auth.repeated_failed_login` name every account behind an
   address.
4. **Account correlation needs an account handle**: anonymous activity is correlated by address only (Day 26 E).
5. **No incident-level recommendations**: advice exists on every alert; the incident page has none of its own (Day 26 W).
6. **Cross-account distributed attacks are not claimed to be detected** (T4).
7. `admin_action` events are stored but no rule reads them (T1); coupons, payments, session anomalies do not exist (T2, T3).
8. Correlation is on demand in the backend's code defaults; SOC-Lite's Compose stack enables scheduled detection (60 s) and automatic correlation by default. This validation ran with detection on demand.
9. UI sessions in SOC-Lite are in memory: a page reload signs the user out.
10. Dashboard time-range control is a disabled placeholder; "Time to resolve" is *Unavailable* until a resolution exists.
11. The sign-in rate limiter and the event throttle are in-process (per server instance).
12. All latency figures are single-machine loopback figures.
13. **SOC-Lite UI quirk, observed once in four scripted runs:** after several status changes in quick succession the incident form's submit button stayed "busy" (the server had finished; the timeline refetch had been cancelled, HTTP 499, by the next invalidation), so the next action could not be submitted until the page was reopened. A person clicking at human speed is unlikely to hit it. SOC-Lite was not changed in this milestone; the final-demo spec detects the state, reopens the incident page and counts occurrences in `demo-results.json` (`ui_stuck_busy_button_reopened_page`, absent when it did not happen).

## 19. Future improvements

Rules for admin-action volume and sensitive-change patterns (reading `audit_action`); distributed credential-stuffing
detection (per-account failures across addresses, closing L1); address-reputation context to separate NAT from one actor;
incident-level recommendations; a working dashboard time range; persistent UI sessions; shared rate-limit storage for several
APORIA instances; real notification channels with human approval; payments and coupon events once those features exist.

## 20. Final conclusion

The integrated system is validated end to end on the merged code, in a clean isolated environment, with real storefront
traffic, an authenticated and durable delivery path, explainable detections, honest classification of every attack outcome
(including the two it does not catch), an incident workflow an analyst can complete in the real interface, recovery from
downtime without loss or duplication, and a privacy posture that held under direct scanning of events, logs and evidence. The
limitations in section 18 are known, documented and unchanged; none is a regression. The project is ready to demonstrate with
`docs/FINAL-DEMO-SCRIPT.md`.
