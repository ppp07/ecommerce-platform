# SOC-Lite integration: setup, local testing and evidence (23.5)

How to connect APORIA to a SOC-Lite instance, how to check that it works, and what was actually verified.
Design and event catalogue: [SOC-LITE-INTEGRATION.md](SOC-LITE-INTEGRATION.md).

## 1. Connect APORIA to your SOC-Lite

**In SOC-Lite** (an administrator does this; APORIA never creates keys):

1. Sign in as an admin, then register a source named `aporia-<env>` (for example `aporia-dev`, `aporia-prod`) with
   `allowed_apps = aporia-web, aporia-admin`. In the API: `POST /api/v1/sources`.
2. Issue an ingest key for that source (`POST /api/v1/sources/{id}/keys`, scope `ingest:write`).
   The full key is shown **once**; copy it straight into the server environment below. Do not paste it into chat, tickets or a repository.
3. Use one source and key per APORIA environment, so a leaked development key cannot write production events.

**In APORIA** (server environment only: `.env.local` for development, the host's secret store for deployments):

| Variable | Required | Meaning |
|---|---|---|
| `SOC_LITE_URL` | yes | Base URL of SOC-Lite's API entrypoint, e.g. `https://soc.example.com`. HTTPS is required anywhere except loopback. A path prefix is kept. |
| `SOC_LITE_API_KEY` | yes | The key from step 2. Never `NEXT_PUBLIC_*`. |
| `SOC_LITE_ENV` | no | `prod`, `staging`, `dev` or `test`; default from `VERCEL_ENV`, then `NODE_ENV`. Part of every event id. |
| `SOC_LITE_ENABLED` | no | `0` or `false` turns reporting off and keeps the settings. |
| `SOC_LITE_TIMEOUT_MS` | no | Per request, 1000 to 15000, default 5000. |
| `SOC_OUTBOX_MAX_PENDING` | no | Queue cap, 10 to 50000, default 5000. |
| `SOC_PSEUDONYM_SECRET` | no | Key for the `acct-` handles; defaults to `BETTER_AUTH_SECRET`. Changing it changes every handle. |
| `CRON_SECRET` | no | 16+ characters. Enables the drain route (section 3). |

With the variables unset the integration is simply off: nothing is generated for transmission, nothing fails.
Misconfiguration (missing key, bad URL, `http://` on a public host in production) is reported by name and never silently ignored.

## 2. Check the connection

```bash
SOC_LITE_URL=http://127.0.0.1:8080 SOC_LITE_API_KEY=... pnpm soc:check
```

Sends one `integration_check` event and prints a verdict (`ACCEPTED`, `REJECTED (401)`, `unreachable`...). It never prints the key or a response body.
Pass the variables explicitly; the script only reads `.env.local` when `SOC_LITE_URL` is not already set.

Staff with `audit:read` (ADMIN) can open `GET /api/admin/soc/health` in a signed-in browser: configuration state and problems, the endpoint host, queue depth by status, the age of the oldest queued event, the last error code and process counters. It contains no secret.

To find the account behind an `acct-...` handle in SOC-Lite: `SOC_PSEUDONYM_SECRET=<the deployment's value> pnpm soc:handle someone@example.com` prints the handle to search for. Without the same secret it prints a different (development) handle and warns.

## 3. Delivery when nobody is browsing

Events are queued in the database (table `security_event_outbox`) and sent right after the request that caused them. If SOC-Lite is down the queue keeps them (backoff up to a minute, give up after 24 hours or 50 attempts) and the next event retries the backlog.
To drain a backlog without waiting for traffic, set `CRON_SECRET` and call `POST /api/internal/soc/drain` with `Authorization: Bearer $CRON_SECRET` from a scheduler. On Vercel, Cron Jobs send that header automatically; a Hobby plan only allows a daily schedule, so no `vercel.json` is committed. Add one when your plan allows a tighter interval:

```json
{ "crons": [{ "path": "/api/internal/soc/drain", "schedule": "*/5 * * * *" }] }
```

The route answers 404 when `CRON_SECRET` is unset or shorter than 16 characters and 401 for a wrong secret; it returns counts only.

## 4. Running the tests

| Command | What it proves | Needs |
|---|---|---|
| `pnpm test:db` | event construction, redaction, outbox, delivery policy against a **mock** receiver | dev database |
| `pnpm test:soc` | the real app emits the right events for real browser workflows, seen on the wire at a **mock** receiver | dev database |
| the end-to-end procedure below | the same events accepted, stored, searchable and detected by a **real** SOC-Lite | Docker, SOC-Lite checkout |

### End-to-end against a throwaway SOC-Lite

Use a separate compose project so your own SOC-Lite, its data and its images are not touched:

```bash
cd ~/Projects/soc-lite
umask 077
# generate throwaway secrets into a private file (values never printed)
{ echo MONGO_INITDB_ROOT_USERNAME=socroot; echo MONGO_INITDB_ROOT_PASSWORD=$(openssl rand -hex 24)
  echo MONGO_APP_USERNAME=socapp; echo MONGO_APP_PASSWORD=$(openssl rand -hex 24); echo MONGO_APP_DB=soclite
  echo SOC_JWT_SECRET=$(openssl rand -base64 48 | tr -d '\n'); echo SOC_ENVIRONMENT=development
  echo FRONTEND_PORT=18090; } > /tmp/aporia-soc-e2e.env
docker compose -p aporia-soc-e2e --env-file /tmp/aporia-soc-e2e.env up -d --no-build
```

Then, following SOC-Lite's `docs/development.md` ("Full-stack smoke test"): create an administrator with `python -m app.cli create-admin`,
log in at `/api/v1/auth/login`, register source `aporia-test` with `allowed_apps = ["aporia-web","aporia-admin"]`, issue a key, and write the key,
the admin password and a random `CRON_SECRET` to private files. Build APORIA, start it by hand with `SOC_LITE_URL=http://127.0.0.1:18090`, `SOC_LITE_API_KEY`, `SOC_LITE_ENV=test`, `CRON_SECRET`, `EMAIL_OUTBOX=1`, `BETTER_AUTH_URL=http://localhost:3100` on port 3100 (log to a file), and run:

```bash
PW_SOC_E2E=1 SOC_E2E_URL=http://127.0.0.1:18090 SOC_E2E_ADMIN_FILE=... SOC_E2E_KEY_FILE=... SOC_E2E_CRON_FILE=... \
SOC_E2E_SERVER_LOG=... SOC_E2E_ENV_FILE=/tmp/aporia-soc-e2e.env SOC_E2E_DIR=~/Projects/soc-lite \
pnpm exec playwright test --project=journeys soc-e2e
```

Tear down with `docker compose -p aporia-soc-e2e --env-file ... down -v` (removes only that project) and delete the files. The test stops and restarts that project's `backend` service to simulate an outage.

## 5. Evidence (run of 2026-12-09, SOC-Lite from the unmodified `~/Projects/soc-lite` images, APORIA production build)

Six tests, all passing against the real service. No SOC-Lite code, rule, threshold or collector was changed.

| # | Requirement | Result |
|---|---|---|
| 1 | APORIA generates normalized events | Real registration, verification, sign-ins and admin refusals produced events with `category`, `action`, `outcome`, `severity`, `source_app`, `metadata.environment`, `acct-` handle, route template. |
| 2 | Transmitted with valid authentication | `X-API-Key` of a source-bound key with `ingest:write`; `pnpm soc:check`: `ACCEPTED`. |
| 3 | SOC-Lite accepts them | `201` responses; outbox rows `SENT` only when SOC-Lite's counts accounted for every event. |
| 4 | Visible in the events API | `GET /api/v1/events?source_ip=...&action=login&outcome=failure` returned the 5 attempts, each stored once; 61 `aporia-web`/`aporia-admin` events read back in the final scan. |
| 5 | Detection pipeline | `POST /api/v1/detection/run` then `GET /api/v1/alerts`: **`auth.repeated_failed_login`** (5 failed authentications from the test address, evidence ids attached) and **`access.repeated_denied`** (10 refusals of a customer on `/admin`) were raised from APORIA-originated events. |
| 6 | Invalid authentication rejected | Wrong key: `401`. No key: `401`. APORIA's sender classified it `hold` (no retry storm) and nothing was stored. |
| 7 | SOC-Lite downtime | With SOC-Lite's backend stopped, registration, verification, two sign-ins and a checkout all completed in about 11 s; the 4 events waited as `PENDING`. After restart the drain route delivered all 4; SOC-Lite held exactly 4. |
| 8 | Retries and duplicates | Same event id sent twice: `accepted:1` then `duplicates:1`, one stored. A mixed batch returned `207` with one accepted and the bad event named as rejected. |
| 9 | No secrets in logs | 61 stored events, SOC-Lite's backend log and APORIA's server log were scanned for the API key, cron secret, password, wrong passwords, session cookie name, `Bearer` and every test email address or local part: none present. |
| 10 | Existing functionality | Full regression, section 6. |
| + | Failures-then-success correlation | The success after the failures carried the same `acct-` handle as the failures. |
| + | Health and drain routes | Health: `401` anonymous, `403` customer, `200` admin with `state: on`, no secret in the body. Drain: `401` without or with a wrong bearer. |

## 6. Regression (Day 23 branch, 2026-12-09)

| Check | Result |
|---|---|
| `pnpm lint`, `tsc --noEmit` | clean |
| `pnpm build` | succeeds |
| `pnpm test:e2e` (desktop + mobile) | 127 passed, 5 skipped |
| `pnpm test:db` | 56 passed |
| `pnpm test:journeys` (SOC specs skip without their flags) | 57 passed, 12 skipped, in 4 of 5 runs; 1 run had one intermittent `toBeVisible` timeout that did not recur in the next three runs |
| `pnpm test:soc` | 6 passed |
| real SOC-Lite end to end | 6 passed |
