# APORIA ↔ SOC-Lite security-event integration

APORIA (a Next.js app on serverless hosting, with PostgreSQL) reports **security-relevant** server-side events to SOC-Lite over its one ingestion endpoint. This document is the architecture and event mapping. It was written in stage 23.1 from SOC-Lite's **actual code** (`backend/app/modules/ingestion/*`, `events/schemas.py`, `detection/normalization.py`, `core/config.py`) and its Day 20 contract (`docs/ecommerce-integration-contract.md`, SOC-Lite `main` at `a1bc885`). Sections marked *Runtime evidence* are filled in by stage 23.5.

Nothing in this integration reads SOC-Lite's database, adds a SOC-Lite endpoint, changes a detection threshold or touches a collector.

## 1. Contract validation (23.1)

Every claim of the Day 20 contract that this integration depends on was checked against the implementation.

| Contract statement | Found in code | Result |
|---|---|---|
| One endpoint `POST /api/v1/ingest/events`, prefix from `api_v1_prefix` | `ingestion/router.py`, `config.py:63` | matches |
| Auth header `X-API-Key`, scope `ingest:write`, key bound to a source that must be `active`; bad key, revoked, expired and disabled source are indistinguishable (`401`) | `ingestion/deps.py` (`APIKeyHeader(name="X-API-Key")`, `source_disabled` audited, same 401) | matches |
| 20 failed-key attempts/min per IP then `429` | `apikey_failure_limiter` in `deps.py` | matches (`APIKEY_FAILURES_PER_MINUTE`, applied in `main.py`) |
| Body `{"events":[…]}`, 1–500 events, ≤ 1 MiB, unknown top-level field rejected | `IngestRequest(extra="forbid", min_length=1)`, `ingest_max_batch_size=500`, `ingest_max_body_bytes=1_048_576`, `EventIn(extra="forbid")` | matches |
| Required: `timestamp` (tz-aware, ≤ 5 min future, ≥ year 2000), `category`, `action`, `severity`, `description` (1–1000), `source_ip`, `source_app` | `EventIn` | matches |
| `category` ∈ authentication, network, web, process, file, system, other; `severity` ∈ info…critical; `outcome` ∈ success, failure, unknown | `Category`, `Severity`, `Outcome` enums | matches |
| `action`/`source_app`: `^[a-z0-9][a-z0-9._-]{0,63}$`, lower-cased | `ActionName`, `AppName`, `_lower_*` validators | matches |
| `metadata`: ≤ 3 levels, ≤ 50 entries, strings ≤ 1024, keys without `.`/leading `$`/control chars, finite numbers | `_check_metadata` | matches |
| `fingerprint`: `^[A-Za-z0-9._:-]{1,128}$`; unique per (API key, fingerprint); first copy wins; partial index (only when present) | `EventIn.fingerprint`, `db/indexes.py:44-49` (`source_key_id`+`fingerprint`, partial on string) | matches |
| `201` all stored/duplicate; `207` partial (rejected or failed); `422` none valid; `503`+`Retry-After: 5` nothing stored; `413`; `429`+`Retry-After` | `ingest_events` status logic, `IngestionService` | matches |
| Response `{accepted, duplicates, rejected, failed, errors[{index, errors[{loc,msg}]}], errors_truncated}`; values never echoed; `failed` message `not stored (storage error); safe to retry` | `IngestResult`, `IngestionService.ingest` | matches |
| Rate limit counts **events** per key, default 600/min, must be ≥ batch size | `ingest_rate_limit_per_minute=600`, `_ingest_limits_consistent` | matches |
| Detection inputs: failed auth = authentication+failure; successful auth = authentication+success, action not containing logout/logoff/signout/sign-out/log-out; denied = non-authentication, outcome ≠ success, and status 401/403 or action containing denied/deny/forbidden/unauthorized/unauthorised; `username` and `status_code`, `method`, `path`, `user_agent` read from `metadata` | `detection/normalization.py` (`Vocabulary`, `META_*`) | matches |
| Checkout, payment, coupon, inventory and admin events are stored with no dedicated rule | no such rules in `detection/` | matches (see limitations) |

**Discrepancies: none found that block this integration.** Two points of the contract are *conventions*, not enforced by SOC-Lite, and APORIA follows them deliberately: the `fingerprint` is optional in the schema but mandatory here (otherwise a retry is stored twice), and `source_app` is self-declared, so the SOC-Lite source should be registered with `allowed_apps` (section 6).

**Not verified statically** and therefore checked at runtime in 23.5: the exact status codes returned by a real running stack; that stored events appear through `GET /api/v1/events`; that detection fires on a controlled burst; behaviour of a bad key and of SOC-Lite being down.

## 2. Architecture

```
 shopper / attacker ──► APORIA (Next.js server code)
                          │  1. decide + respond to the person (never waits for SOC-Lite)
                          │  2. build + validate + redact a normalized event      [producer]
                          │  3. insert one row into the local outbox (Postgres)  [outbox]
                          ▼
                 security_event_outbox  ── bounded, durable, survives restarts and serverless instances
                          │  4. after the response (`after()`), and on a schedule: claim a batch
                          ▼
              HTTPS POST /api/v1/ingest/events  (X-API-Key, server only)          [delivery]
                          │  5. 201/207/4xx/429/503 → mark SENT / retry later / quarantine
                          ▼
                     SOC-Lite → store → detection → alerts → incidents
```

**Boundaries**

- APORIA talks to SOC-Lite **only** over HTTP. It never connects to SOC-Lite's MongoDB and holds no database credential for it.
- The API key lives only in server environment variables. No client component, no `NEXT_PUBLIC_*`, no response body, no log line.
- **Event generation is separate from transmission.** The producer is pure (build, validate, redact → a plain object). Delivery only moves stored rows. Either can be replaced or tested alone.
- **Fail open.** Customer operations never await SOC-Lite and never fail because of it. Even the outbox insert runs after the response and swallows its own errors.

**Why a database outbox** (and not an in-memory queue): APORIA runs on serverless instances that are frozen or discarded at any time, so an in-memory queue loses events. The contract itself recommends a durable spool when loss matters. APORIA already has PostgreSQL, so this adds one small table and **no new infrastructure** (no Redis, no broker, no worker service). Delivery is driven by `after()` after a request that produced an event, plus a protected drain route that a scheduler can call (section 5).

## 3. Source identity

| Item | Value | Notes |
|---|---|---|
| Registered SOC-Lite **source** | `aporia-<environment>` (e.g. `aporia-prod`, `aporia-staging`, `aporia-dev`) | one source and one key per environment, created by a SOC-Lite admin |
| `source_app` | `aporia-web` (storefront, accounts, auth API, checkout) and `aporia-admin` (admin console and its actions) | set `allowed_apps` on the source to these two |
| `metadata.environment` | `prod`, `staging`, `dev` or `test` | derived from `SOC_LITE_ENV`, else `VERCEL_ENV`, else `NODE_ENV` |
| `fingerprint` | `<source_app>:<environment>:<uuid v4>` | created once with the event, stored in the outbox, never recomputed on retry (≤ 128 chars) |
| `timestamp` | the time the event happened, `new Date().toISOString()` (UTC, `Z`) | clocks must be NTP-synchronised; > 5 min ahead is rejected |

## 4. Event model and mapping

### 4.1 Normalized wire format

Exactly the fields SOC-Lite accepts, nothing else: `timestamp`, `category`, `action`, `outcome`, `severity`, `description`, `source_ip`, `source_app`, `metadata`, `fingerprint`. APORIA never sends `raw`, `destination_ip` or any unknown field.

- **`description`** is a fixed sentence per event type. It never contains user input, so it cannot carry personal data or injected text.
- **`metadata`** is allow-listed **per event type**: keys not on the list are dropped, strings are cut to 200 characters, and secret-shaped values are replaced by `[redacted]` (section 4.4).
- **`username`** is always `acct-<16 hex>` on events that have an account (events with no account, such as `auth_rate_limited`, `password_reset_completed`, `password_reset_failed`, `email_verification_failed` and unauthenticated `admin_action_denied`, carry no `username`), a keyed HMAC (`SOC_PSEUDONYM_SECRET`, else the auth secret) of the lower-cased login email. It is identical for failed and successful logins and for known and unknown accounts, so SOC-Lite's failures-then-success rule correlates per account. **Never an email address.** To find the account behind a handle, run `pnpm soc:handle <email>` and compare (it needs the same secret).

### 4.2 Event catalogue

Severity is chosen by APORIA. "Rules" = how SOC-Lite's existing pipeline treats it (from `normalization.py` and the contract section 3.5).

| APORIA `action` | category | outcome | severity | Emitted when | SOC-Lite rules |
|---|---|---|---|---|---|
| `login` | authentication | success | info | sign-in succeeds | `auth.success_after_failures`, `multiple_source_ips`, `unusual_source_ip`, geo rules |
| `login` | authentication | failure | low | wrong email or password (one event per attempt; no pre-aggregation) | `auth.repeated_failed_login` (5/5 min), `brute_force` (20), `password_spray`, slow brute force |
| `account_registered` | other | success | info | account created | stored only (deliberately **not** authentication) |
| `email_verified` | other | success | info | verification link confirmed | stored only |
| `email_verification_failed` | other | failure | low | invalid, expired or reused verification token submitted | stored only |
| `password_reset_requested` | authentication | unknown | info | reset requested (outcome `unknown`, so login rules ignore it) | ignored by auth rules |
| `password_reset_completed` | other | success | info | password reset finished (other sessions revoked) | stored only |
| `password_reset_failed` | other | failure | low | reset token invalid or expired | stored only |
| `auth_rate_limited` | web | failure | medium | APORIA's own limiter answered 429 on an auth endpoint (a measurable repeated-attempt signal) | `events.high_volume`, `ecommerce.auth_rate_limit_abuse` (3 low, 10 medium, 30 high per 10 min, per account else address) |
| `admin_access_denied` | web | failure | medium | a signed-in non-staff user requested an admin page | `access.repeated_denied` (action contains `denied`), `ecommerce.admin_access_abuse` (3 medium, 10 high per 10 min, per account) |
| `admin_action_denied` | web | failure | medium | an admin Server Action was refused (anonymous, or role lacks the permission, e.g. forged replay) | `access.repeated_denied`, `ecommerce.admin_access_abuse` (shares the count with `admin_access_denied`) |
| `customer_resource_access_denied` | web | failure | medium | a customer asked for another customer's order or address | `access.repeated_denied`, `ecommerce.resource_access_probing` (3 medium, 10 high per 10 min, per account) |
| `admin_action` | system | success | info → medium | a privileged admin change committed (product, category, stock, order status). Raised to medium for destructive changes (archive, cancel, stock removal) | stored only |
| `checkout_failed` | other | failure | low | an order was not placed (stale price, out of stock, unverified email, empty cart, bad address) | `ecommerce.checkout_failure_burst` (3 low, 6 medium, 12 high per 10 min, per account) |
| `checkout_flagged` | other | unknown | medium | APORIA's own heuristic fired: ≥ 3 failed checkouts by one account in 10 min, or a high-value first order from a brand-new account | `ecommerce.checkout_flagged` (medium) for a new-account high-value flag; the `repeated_failures` flag is deliberately not alerted a second time, its failures are covered by `checkout_failure_burst` |
| `inventory_manipulation_attempt` | other | failure | medium | a cart request with an impossible quantity (not a positive integer, or above the per-line maximum): cannot come from the UI | `ecommerce.inventory_manipulation` (2 low, 5 medium, 15 high per 10 min, per account) |
| `order_transition_rejected` | other | failure | low / medium | an order status change was refused; medium when a **customer** attempts a staff-only transition (forged request) | `ecommerce.order_transition_abuse` (3 low, 6 medium, 15 high per 10 min, per account) |
| `integration_check` | system | success | info | operator ran the connectivity check | stored only |

Not implemented, because the feature does not exist in APORIA: **coupons** (no coupon abuse events), **session anomaly** detection, **payment failures** (the checkout is a test and takes no payment). Logout and ordinary browsing are deliberately not reported.

Examples of the exact wire shape for each are in the SOC-Lite contract section 7; APORIA's producer emits the same structure.

### 4.3 Client IP and request context

`source_ip` is mandatory and drives every IP-based rule, so it is taken only from the platform's forwarding header: the first valid entry of `x-forwarded-for`, else `x-real-ip`, validated as an IP literal. This is the same trust assumption APORIA's own rate limiter already makes (correct on Vercel, which sets the header; behind any other proxy it must be overwritten by a proxy you control). **An event with no valid IP is not sent** (no placeholder address is ever invented); it is counted as dropped. In local development with no proxy the loopback address is used and `origin` is `internal`.

`metadata` keys read by SOC-Lite rules and used by APORIA: `username`, `status_code`, `method`, `path` (a route **template**, never a URL with a query string), `user_agent` (≤ 200 chars). Extra keys: `environment`, `request_id`, `session_ref` (HMAC of the session id, never the cookie), `reason` (machine code), `origin`, and event-specific counters and references (order reference, SKU, quantities).

### 4.4 What is never sent

Passwords, password hashes, reset or verification tokens, session cookies or IDs, API keys, `Authorization` headers, payment data, request bodies or form contents, full URLs, names, addresses, phone numbers and **email addresses** (at most the email *domain* on registration). Enforced three ways: allow-listed metadata per event type; a redactor that replaces secret-shaped strings (long base64url tokens, JWT-shaped values, `Bearer …`, cookie fragments, anything containing `@`) before an event is stored; and tests that scan every outgoing payload and every log line.

## 5. Delivery behaviour

| Situation | What APORIA does |
|---|---|
| Not configured (`SOC_LITE_URL`/`SOC_LITE_API_KEY` missing) | events are **not** generated into the outbox; one startup-style log line says integration is off; customer flows unaffected |
| `http://` URL outside loopback in production | refused (HTTPS required in deployed environments); reported by the health check |
| `201` | rows marked `SENT` |
| `207` | stored/duplicate rows `SENT`; `rejected` rows quarantined as `DEAD` (retrying cannot succeed; error **locations** are logged, never values); `failed` rows retried |
| `422` / schema errors | all rows `DEAD`; fix is a code change |
| `400`, `403`, `404`, `405` and any other unexpected status | held for 15 minutes like `401` (`http_<status>`); an operator must fix the URL or key |
| `401` | **no tight loop** (SOC-Lite locks an IP after 20 failures/min): rows are held for 15 minutes and the health check reports `auth_rejected` |
| `413` | batch is halved and retried; a single oversized event is `DEAD` |
| `429` | wait at least `Retry-After` |
| `503`, `502`, `504`, network error, timeout | exponential backoff `min(60 s, 1 s × 2ⁿ) × (1 + random 0..1)`, so up to about 120 s, same fingerprints |
| Giving up | after 24 h or 50 attempts a row is `DEAD`; the outbox is capped (`SOC_OUTBOX_MAX_PENDING`, default 5,000 per environment): when full, a new info or low event is itself dropped (`overflow`, counted), while a medium-or-higher event evicts up to 20 of the oldest pending info/low rows |

Delivery **never claims success it did not get**: only a `2xx` with the row's index absent from `errors` marks it `SENT`. Duplicates are safe because SOC-Lite de-duplicates by (key, fingerprint) and the fingerprint is fixed at creation.

Drain: after any request that produced an event, `after()` flushes a batch. `/api/internal/soc/drain` (GET or POST, protected by `CRON_SECRET`; answers 404 when `CRON_SECRET` is unset or shorter than 16 characters) lets a scheduler flush a backlog. Batches are ≤ 100 events and flushed every few seconds at most, well inside SOC-Lite's 600 events/min/key limit; the producer additionally throttles floods per (action, IP) so an attacker cannot turn APORIA into an event cannon.

## 5a. Where each event is produced (23.4)

All reporting is **fail-open** (a reporting error can never change a response) and runs after the outcome is known.

| Event | Produced by | Notes |
|---|---|---|
| `login_succeeded`, `login_failed` | Better Auth `hooks.after` (`src/lib/auth/security-hooks.ts`) | Only 401s are reported as failures (a malformed request is not a credential guess). Same `acct-` handle for both, so SOC-Lite's failures-then-success rule works per account. |
| `account_registered` | same hook, `/sign-up/email` success | Email *domain* and marketing opt-in only. Refused sign-ups (validation, duplicate email) are not events. |
| `password_reset_requested/completed/failed` | same hook | A request is reported whether or not the account exists (the endpoint answers identically). |
| `auth_rate_limited` | `src/app/api/auth/[...all]/route.ts` | Better Auth refuses before any hook runs, so the route wrapper reports HTTP 429s. |
| `email_verified`, `email_verification_failed` | `confirmEmail` action | Fires on the single-use consume, never on merely opening the link. |
| `admin_access_denied` | `requirePermissionPage` / `requireStaffPage` | Signed-in non-staff user on an admin page. Anonymous visitors are redirected by the proxy and are not events (ordinary scanning). One event per request (layout and page both authorize). |
| `admin_action_denied` | `assertPermission` | A customer, or a session the server cannot match, calling an admin action. A request with no cookie at all never reaches the action (proxy gate). |
| `customer_resource_access_denied` | order pages, `cancelMyOrder`, address actions, checkout address | Only when the id **exists under another account**. A mistyped or stale id is not an attempt. |
| `admin_action` | after each admin transaction commits (`src/modules/admin/actions.ts`, `orders/actions.ts`) | Never inside the transaction, so a rollback or a refused change cannot report. Severity `medium` for archive, order cancel and stock removal. |
| `checkout_failed` | `placeOrderAction` | Reason code only (`price_changed`, `out_of_stock`, `address`, ...). |
| `checkout_flagged` | `src/lib/soc/domain.ts` | (a) the 3rd failed checkout by one account in 10 minutes; (b) a first order of at least ₹50,000 from an account under 15 minutes old. These heuristics live in APORIA because SOC-Lite has no e-commerce rules. They read the outbox, so they only run while SOC-Lite reporting is configured. |
| `inventory_manipulation_attempt` | cart actions | Quantities the storefront cannot send: fractions, negatives, above the per-line cap of 10. |
| `order_transition_rejected` | order actions | Illegal or forbidden transitions; `medium` when a customer attempts a staff-only one. Races (`CONFLICT`) are not reported. |

Not instrumented, deliberately: ordinary browsing, coupons (there are none), payments (orders are test orders), session anomalies (no data to measure them).

`metadata.path` is a route template (id-like segments become `{id}`), taken from a request header the proxy sets on private routes (`x-aporia-path`).

## 6. SOC-Lite setup an admin performs (no key is created by this code)

1. In SOC-Lite → Sources, register `aporia-<env>` with `allowed_apps = aporia-web, aporia-admin`.
2. Issue a key for that source (shown once). Put it only in APORIA's server environment as `SOC_LITE_API_KEY`.
3. Use HTTPS for `SOC_LITE_URL` anywhere that is not your own machine.

Detailed steps, configuration variables, the local test procedure and the recorded end-to-end evidence are in [SOC-LITE-LOCAL.md](SOC-LITE-LOCAL.md).

## 7. Known limitations

- Since Day 24 SOC-Lite has seven e-commerce rules (see `docs/DAY-24-DETECTION-VALIDATION.md` and SOC-Lite's `docs/ecommerce-detection-coverage.md`). They group by the pseudonymous handle, never across accounts, and are alert-only. They need a SOC-Lite build that contains them; an older SOC-Lite still stores the events and runs only its original rules. Registration, verification, password-reset events, `admin_action` and `integration_check` are stored and searchable only: no rule is justified for them, and `admin_action` volume would need SOC-Lite to expose `audit_action`. APORIA's own heuristics (`checkout_flagged`) still run on the APORIA side.
- The per-key idempotency namespace changes on key rotation; finish draining the outbox before retiring an old key.
- SOC-Lite's ingest rate limiter is in memory and resets on restart.
- Detection runs on SOC-Lite's schedule (or on demand), so alerts appear after the next run, not instantly.
- End to end (Day 23 and Day 24) the following fired from real storefront behaviour: `auth.repeated_failed_login`, `access.repeated_denied` and all seven `ecommerce.*` rules. `auth.success_after_failures` needs 10 failures from one address in 10 minutes; APORIA's sign-in limiter (5 per minute) makes that reachable in about two minutes, not impossible, so it is slow rather than unreachable. It was not driven end to end; the shared handle it needs (the same `acct-` value on failure and success) was verified instead.
- `checkout_flagged` and the other APORIA-side heuristics read the outbox, so they do not run while the integration is unconfigured or disabled.
- Anonymous requests to `/admin` are turned away by the proxy gate and are not reported (they would be constant internet scanning noise); a forged or expired session cookie is.
- Customer-visible logins through the Better Auth REST endpoints are covered by the hook; any future sign-in method (social login, magic link) needs its own path added to `src/lib/auth/security-hooks.ts`.
