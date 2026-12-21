# Day 41 report: health, CSP reporting, deployment preparation

Date: 2026-12-21. Branch `feat/day-41-health-csp-reporting` from `main` (`05a7603`, Days 38-40 merged via PR #11).
**Nothing is committed, pushed, merged or deployed.** No Vercel project, production database, migration, seed or deletion was touched.

## 1. Implemented
- **Health** (`src/lib/health.ts`, `src/app/api/health/{live,ready}`): liveness touches nothing; readiness checks environment validity and one `SELECT 1`
  with a 2 s timeout, 5 s/2 s result cache, shared in-flight check, throttled coarse-code logging. 200/503, `no-store`, no secrets. Contract: `OPERATIONS.md`.
- **CSP reporting** (`src/lib/security/csp-report.ts`, `src/app/api/csp-report`): policy gains `report-uri` and `report-to`; responses carry
  `Reporting-Endpoints`. Endpoint: POST only, 8 KB capped streaming read, content-type check, shape validation (legacy and Reporting API), directive allow-list,
  URL redaction (origin / origin+path, ids masked), policy/sample/referrer dropped, per-IP (20/min) and global (300/min) limits, deduplicated log gate. 204/400/405/413/415/429. The CSP was not weakened (no `report-sample`).
- **Instrumentation** (`src/instrumentation.ts`) now logs invalid production configuration (names only) instead of throwing, because a throwing hook makes Next
  answer every request, health routes included, with a bare 500. Per-request fail-closed guards remain and are tested.
- **Preview env** (`src/lib/env/validate.ts`): on `VERCEL_ENV=preview`, `NEXT_PUBLIC_SITE_URL` is not required and `https://$VERCEL_BRANCH_URL` is a trusted origin; production unchanged.
- **`/_global-error`**: Next 16.5 prerenders its own built-in `_global-error.html` (verified in the build output: it does not use our component, has un-nonced scripts, cannot hydrate).
  Not fixable without weakening the CSP; documented. `src/app/global-error.tsx` is the runtime boundary and needs no JavaScript.

## 2. Security decisions
Liveness and readiness are separate so a database outage cannot restart healthy instances; readiness answers with coarse states only; the report endpoint is
unauthenticated by necessity, so it is size-, rate- and log-bounded and treats every field as untrusted text; limits are per instance (best effort on serverless).

## 3. Tests (local, all passing)
| Suite | Result |
|---|---|
| lint / typecheck / build | clean (lint after fixing 2 warnings) / clean / success |
| unit | 96 passed (new: 7 health, CSP-report redaction/parse/size/limiter/log gate, preview env) |
| build-independence | 6 passed (extended: live 200 and ready 503 with unreachable DB and with missing production config, no leakage) |
| e2e desktop health + csp-report + csp | 31 passed (valid, malformed, oversized, wrong type, method, rate-limit cases) |
| journeys | 62 passed |
Not rerun (unchanged areas): db suite, SOC-Lite, mobile project. The env.spec lint fix was made after the last full unit run (re-run noted in section 6).

## 4. Documents added
`OPERATIONS.md` (contracts, monitoring), `VERCEL-PREVIEW-CHECKLIST.md` (names only), `DATABASE-RELIABILITY.md` (branches, restore, pooling, migrations, retention table). `SECURITY.md` and `DEPLOYMENT.md` updated.

## 5. Not done, and why
- **Retention pruning code**: not built; no retention decision exists and it would be unreviewed deletion code. Sketch in `DATABASE-RELIABILITY.md`.
- **Real browser CSP report delivery**: Playwright's headless Chromium never sends reports; verify on the preview.
- **Vercel/Neon behaviour** (pool sizes, restore window, cold starts, Toolbar CSP noise) is from documentation and code reading, unmeasured.

## 6. Blockers and Day 42 plan
Blockers: authorisation to create the Vercel project, Neon preview branch, domain, Resend sender, plan choice, audit-log retention decision.
Day 42 (recommended): with authorisation, create the preview using the checklist; run health, auth, checkout and CSP-report checks in a real browser; measure cold starts and
pooling; then decide retention and build `db:prune`. Commit Day 41 (needs your go-ahead).
