# Operations: health checks and CSP reporting (Day 41)

All three endpoints are unauthenticated, return `Cache-Control: no-store`, and never include connection strings,
credentials, stack traces, variable names, user data or infrastructure detail.

## Health

| Endpoint | Purpose | Touches | Success | Failure |
|---|---|---|---|---|
| `GET /api/health/live` | Liveness: the process answers HTTP. Use for "restart me if dead". | Nothing (no DB, no env) | `200 {"status":"ok"}` | (none; no answer means dead) |
| `GET /api/health/ready` | Readiness: can this instance serve real traffic. Use for "send traffic here". | Environment validity, one `SELECT 1` | `200 {"status":"ready","checks":{"environment":"ok","database":"ok"}}` | `503 {"status":"unready","checks":{...}}` |

Check values: `environment` is `ok` or `fail`; `database` is `ok`, `fail`, `timeout` or `not_configured`.
Details of readiness (`src/lib/health.ts`): DB ping has a 2 s timeout; the result is cached 5 s when ready and 2 s when unready,
concurrent probes share one in-flight check, so a probe storm cannot add database load; failures are logged at most once per
30 s with a coarse code only. An invalid production configuration yields `503` with `environment: "fail"` and no database
query. Liveness must never depend on readiness: a database outage must not restart healthy processes.

Monitoring use: point an uptime monitor (or Vercel/other platform check) at `/api/health/ready` for alerting and at
`/api/health/live` for restart decisions; alert on 2+ consecutive `503`. `/api/health/catalogue` is older, reports catalogue
source and is not a probe. A bare `500` from either route means the framework itself failed, not a dependency.

## CSP violation reports

The policy ends with `report-uri /api/csp-report; report-to csp-endpoint`, and every response carries
`Reporting-Endpoints: csp-endpoint="/api/csp-report"`. Chromium browsers use `report-to` with `Reporting-Endpoints`; browsers
without it (support varies; verify current status) fall back to `report-uri`. No `report-sample` (no page content is sent).

`POST /api/csp-report` accepts `application/csp-report`, `application/reports+json` or `application/json`.

| Status | When |
|---|---|
| 204 (empty) | Accepted (and logged, throttled). |
| 400 | Not JSON, or not a recognised report shape |
| 405 | Any method but POST |
| 413 | Body over 8 KB (read is aborted at the cap) |
| 415 | Wrong content type |
| 429 + `Retry-After: 60` | More than 20 reports per minute per client address, or 300 per minute globally |

Handling: at most 10 reports per request; the directive must be on a fixed allow-list (else `unknown`); blocked URI reduced to
its origin (or a keyword such as `inline`, `eval`); document URL reduced to origin + path with query, fragment and credentials
removed and long id-like segments masked; policy text, script samples and referrers are dropped; nothing from a report is
executed or echoed; nonces, cookies and tokens are never logged. Log lines are one JSON line `{"msg":"csp.violation",...}`,
deduplicated per window with a cap on distinct lines and a suppressed count, so a flood cannot fill the logs.
Limits are in memory per instance (best effort on serverless; the global cap bounds the damage). Query the logs for
`csp.violation` and group by directive and blocked origin; a rising count after a deploy usually means a new third-party script.

Verification gap: Playwright's headless Chromium never sends CSP reports, so real browser delivery is untested locally. Check
it in a real browser on the preview (Day 42): load a page with DevTools, trigger a violation in the console, and confirm a
`csp.violation` line.
