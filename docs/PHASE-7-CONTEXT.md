# Phase 7 context

Persistent context for the roughly 75-day Phase 7 roadmap. Written on 2026-12-19 from the repositories as they stood
that day (APORIA `main` at `6b50d9d`, SOC-Lite `main` at `089bb86`). It points at existing reports instead of
repeating them. **Updated for Day 41.** **Where this file and a dated report disagree, the code wins; check before relying on either.**
Nothing here is a claim that a planned item exists.

## 1. The two projects (never mix their changes)

| | SOC-Lite | APORIA |
|---|---|---|
| Path / GitHub | `~/Projects/soc-lite`, `ppp07/soc-lite` | `~/Projects/ecommerce-platform`, `ppp07/ecommerce-platform` |
| What | Security event monitoring, detection, alerting, incident management | India-first curated technology e-commerce storefront |
| Stack | FastAPI, Python, MongoDB, React/TypeScript/Vite, Docker Compose | Next.js 16.5.1 (App Router), React 19, TypeScript, Tailwind 4, Prisma 7.10, Neon PostgreSQL, Better Auth 1.7, pnpm |
| Link | Receives events at `POST /api/v1/ingest/events` (`X-API-Key`) | Sends security events from a Postgres outbox; never reads SOC-Lite's database |

## 2. The Phase 7 roadmap

One stage at a time. A stage name is not permission to build the next one.

| Stage | Days | Goal | State |
|---|---|---|---|
| 1. SOC-Lite login experience | 31-36 | Standalone analyst/admin sign-in, RBAC and session review, accessibility, Playwright in CI | **Complete, merged** (PR #57, merge commit `089bb86`) |
| 2. APORIA security audit and launch preparation | 37-44 | Audit, secrets and history, database and migrations, email and domain, Vercel preview, tests on the preview, rollback plan, deployment, smoke tests | **In progress.** Day 37 audit committed (`c3ff8c8`, `DAY-37-PRODUCTION-READINESS-REPORT.md`). Day 38 committed locally, **unpushed** (`DAY-38-REPORT.md`): history scan, account disable, CI and dependency hygiene, Neon check. **Day 39 done locally, uncommitted, unpushed** (`DAY-39-REPORT.md`): F1 build without a database closed and tested, F3 central environment validation, F2 auth URL and secure cookies (closed in code; real HTTPS unverified until the preview). The plan's original Day 39 topics (Neon branch policy, pooling, backups, audit-log pruning) were **not** done. **Day 40 done locally, uncommitted, unpushed** (`DAY-40-REPORT.md`): nonce-based CSP, cold catalogue read faster, benchmark script. Days 38-40 merged to `main` (PR #11, `05a7603`). **Day 41 done locally, uncommitted** (`DAY-41-REPORT.md`): health endpoints, CSP reporting, preview env handling, Vercel/Neon preparation docs. Day 41 merged (PR #17, `0e31e01`). **Day 42 preparation done locally, uncommitted** (`DAY-42-PREVIEW-PREPARATION.md`); provider steps await the user's credentials. **Day 42 preview verification mostly done, uncommitted** (`DAY-42-REPORT.md`): health, HTTPS cookies/headers, nonce CSP and real-browser CSP report delivery, register/login/session, cart/wishlist verified on the preview (Deployment Protection kept on, user-supplied automation bypass). The sign-in bug (`next=/account` left the user on `/login`) was fixed in commit `b125b41`, pushed to the `preview` branch and **verified fixed on the deployed preview on Day 43** (`DAY-43-REPORT.md`); `main` does not contain it yet. Synthetic `preview-smoke-*` accounts were cleaned from the shared Neon dev branch (9 deleted, 0 left); three more preview regression runs passed 7/7. Checkout/order confirmation, cold starts, pool use and Vercel settings checks remain; function region (`iad1`) vs edge (`bom1`) suspected latency floor. Days 43 to 44 not started |
| 3. SOC-Lite production deployment | 45-53 | Hosting decision, production images, managed MongoDB (private), deploy, domains/HTTPS/CORS/cookies, monitoring, backups, remote acceptance | Not started |
| 4. SOC-Lite SaaS transformation | 54-69 | Multi-tenancy designed in from the start, organizations and RBAC, tenant isolation tests, API-key lifecycle, ingestion protection and queues, retention/export, SDK, onboarding, metering, notifications | Not started |
| 5. Business validation | 70-75 | Market, ICP, pricing hypotheses, 2-3 pilots, feedback | Not started |

Stage 2 day plan: 37 full codebase/dependency/architecture/production-configuration audit; 38 secret scan, Git history,
API, admin and auth review; 39 database, Prisma migrations, Neon, pooling, backup plan; 40 build, tests, accessibility,
mobile, SEO, images; 41 production environment, email readiness, domain, Vercel preview; 42 automated and manual tests
against the preview; 43 fixes, rollback plan, release checklist; 44 production deployment, domain/HTTPS, smoke tests.
Tasks that need more time (tenant isolation, ingestion reliability, security testing in Stage 4) must not be rushed to
fit a calendar. Hosting ideas (Vercel + Neon for APORIA; Render/Railway + MongoDB Atlas for SOC-Lite) are directions to
investigate, not decisions. Pricing stays a hypothesis until there is evidence.

Standing Stage 2 limits: **no real payments** (a real gateway needs its own integration, signed-webhook verification,
reconciliation and refund testing) and **no claim of real email delivery** until it is configured and verified.

## 3. SOC-Lite after Stage 1 (Days 31-36)

Records: `soc-lite/docs/DAY-31-AUTH-AUDIT.md`, `DAY-33-AUTH-VERIFICATION.md`, `DAY-34-REPORT.md`, `DAY-35-REPORT.md`,
`DAY-35-AUTH-SECURITY-REVIEW.md`, `DAY-36-REPORT.md`, `STAGE-1-COMPLETION.md`, plus `security.md` section 3 and
`KNOWN-LIMITATIONS.md` entries 22-24.

- **Implemented:** standalone `/login` (analyst) and `/login/admin`; roles viewer < analyst < admin enforced by the
  backend on every request (role re-read from the database); 15-minute in-memory access token and an `HttpOnly`,
  `SameSite=Strict` rotating refresh cookie with reuse detection; revocation on password change, deactivation and
  reactivation; lockout (5 failures, 15 min) and rate limits (IPv6 grouped by /64); a login `Origin` guard; wrong-portal
  sign-in is undone and revoked; accessibility polish; Playwright mocked and real-backend projects in CI.
- **Verification:** merged PR #57 passed all 7 CI jobs; local backend 1959 tests at 96% coverage; a 39-step real-browser
  walkthrough of the production build.
- **Deferred, not implemented:** admin MFA, password recovery, lockout redesign, global access-token revocation (an
  access token stays valid up to 15 minutes after sign-out). Design options only: `DAY-35-LOCKOUT-DESIGN-PROPOSAL.md`,
  `DAY-35-ADMIN-MFA-DESIGN-NOTE.md`.
- **Not performed:** VoiceOver, NVDA, Windows High Contrast, password-manager, real browser zoom, Firefox and WebKit checks.
- **Open operational item (local, not a code defect):** the user's local Compose stack reads
  `SOC_CORS_ALLOWED_ORIGINS` from the git-ignored `.env`, where it was `http://localhost:5173`, so the console at `:8080`
  got 403 on sign-in. On 2026-12-19 the backend container was recreated with a shell override that includes `:8080`;
  that lasts only until the next `docker compose up` unless the `.env` line is changed by its owner.
- **Roadmap file:** `soc-lite/docs/roadmap.md` still stops at the old 30-day plan and does not mention Phase 7.

## 4. APORIA: what exists (from code and docs, not from this summary)

Repository facts (2026-12-19): 67 commits since 2026-12-07; PRs #1-#10 all merged; the last is Day 28 documentation.
`main` is `6b50d9d` (a GitHub-web README line-wrap edit after the Day 28 merge, now fast-forwarded locally). The last
CI run on `main` (2026-12-13) succeeded. CI (`.github/workflows/ci.yml`) runs lint, typecheck and three Playwright
suites against a throwaway `postgres:17`, with no cloud credentials. It has no secret-scanning or dependency-audit job.

**Implemented** (`docs/ARCHITECTURE.md`, `AUTH.md`, `ADMIN.md`, `SHOPPING.md`, `ORDERS.md`, `SECURITY.md`):
- Catalogue on Neon PostgreSQL through Prisma (6 migrations: init, auth, admin, shopping, orders, security_outbox).
- Better Auth accounts; roles CUSTOMER / STAFF / ADMIN; `role` cannot be set by clients; no public admin registration;
  first admin only through `pnpm admin:bootstrap` (refuses a second bootstrap, never demotes the last admin).
- Email verification required before checkout (hashed single-use 24 h tokens; the link never signs anyone in).
- Persistent cart and wishlist; **test checkout only** (`paymentMode='TEST'` enforced by a database CHECK constraint);
  orders with idempotency, atomic stock and a guarded status machine; admin console with an audit log.
- Layered authorization: an optimistic proxy gate (not authorization), server-side checks in every page/action/route,
  zod validation, database constraints. Database-backed rate limits. Security headers; production CSP and HSTS.
- Security-event integration: a durable Postgres outbox delivering pseudonymized, allow-listed events to SOC-Lite
  (`docs/SOC-LITE-INTEGRATION.md`, `SOC-LITE-LOCAL.md`). Fail-open: customers never wait on SOC-Lite.
- Validation record: `docs/FINAL-PROJECT-VALIDATION-REPORT.md` (2026-12-11): 18 attack scenarios, 13 detected, 1 blocked
  by the application, 1 not detected, 3 benign, 5 not tested; 18 incident-lifecycle scenarios (15 passed, 3 partial).

**Added on Day 38 (local, uncommitted, not yet on GitHub):** account disable (`users.status`, admin-only `user:disable`,
sessions deleted atomically, never the last active administrator; migration `20261219000000_user_status`); Next.js
16.5.3; a gitleaks job, a dependency-audit job and Dependabot config; `.mcp.json` ignored. The Neon `dev` branch does
**not** yet have the new migration, so this code cannot sign anyone in against it until it is applied (needs approval).
History was scanned clean (4 reviewed test fixtures, allow-listed narrowly). `pnpm audit` is **not** a reliable
vulnerability check (it missed eight Next.js 16.5.1 advisories); Dependabot alerts are disabled on the repository.

**Added on Day 39 (local, uncommitted, not on GitHub):** `pnpm build` needs no database or secrets (the catalogue renders per request: `loadCatalogue()` calls `connection()`; no `generateStaticParams` on catalogue routes; `getCurrentUser()` awaits `headers()` before building auth); `src/lib/env` validates configuration (modes: development, local-production, production; names only, never values) at server start and on use; `BETTER_AUTH_URL` and `NEXT_PUBLIC_SITE_URL` are required in production, `VERCEL_URL` only on previews, Secure host-only cookies, no wildcard trusted origins, no seed data or file outbox in production. New: `pnpm test:unit` (42), `pnpm test:build` (6, hermetic copy, no env file), `pnpm env:check`, a CI job `build-independence` (not yet run on GitHub). Trade-off: the storefront is no longer static HTML (not benchmarked). Next.js keeps serving after an instrumentation error, so fail-closed is per request.

**Added on Day 40 (local, uncommitted, not on GitHub):** per-request nonce CSP built in `src/proxy.ts` from `src/lib/security/csp.ts` (scripts nonce-only with `strict-dynamic`, no `unsafe-inline`/`unsafe-eval`; styles by nonce, with `style-src-attr 'unsafe-inline'` as the one documented exception; Motion receives the nonce through `<MotionConfig nonce>`; every page including the 404 is dynamic so it can carry a nonce; API routes carry the policy too). The catalogue cache miss now issues five parallel flat reads joined in memory (`catalog/map.ts`), cold ~1.3 s to ~0.8-1.0 s; warm pages were already 5-10 ms with ~0 DB transactions and were not changed. `pnpm perf:bench` (raw numbers in `docs/day-40-evidence/`). Tests: 70 unit, 6 build, 155 e2e (28 CSP), 66 db, 62 journeys, 6 SOC, all passing. Open: `/_global-error` cannot hydrate under the policy, no CSP reporting endpoint, cold starts on Vercel unmeasured, real HTTPS still Day 42.

**Not implemented or not verified:**
- No deployment of any kind: no `vercel.json`, no Vercel project, no domain, no HTTPS. `docs/DEPLOYMENT.md` says
  "preparation only".
- Real email delivery has never been tested (`RESEND_API_KEY`, `EMAIL_FROM` and a verified sender domain are not
  configured; without them mail goes to a development outbox that returns 404 in production).
- Real payments do not exist (Razorpay variables are reserved and unused).
**Added on Day 41 (local, uncommitted):** `/api/health/live` and `/api/health/ready` (contract in `docs/OPERATIONS.md`), `/api/csp-report` with `report-uri`/`report-to` and `Reporting-Endpoints`, instrumentation logs instead of throwing, preview-aware env (`VERCEL_BRANCH_URL` trusted, site URL optional on previews), `/_global-error` limitation confirmed and documented, `VERCEL-PREVIEW-CHECKLIST.md`, `DATABASE-RELIABILITY.md`. Open: real-browser CSP report delivery, retention pruning (undecided), preview itself (Day 42).

- No MFA, per-account lockout or CAPTCHA; no image uploads; CSP is nonce-based since Day 40 (only `style-src-attr 'unsafe-inline'` remains).
- `pnpm audit --prod` was last recorded on 2026-12-08. Full test counts in the Day 27 report are from 2026-12-11 and
  were not re-run for this document.
- The integration was validated against SOC-Lite `9825730`. SOC-Lite has since changed (Stage 1: login Origin guard,
  /64 rate-limit keys, which also apply to the failed-API-key limiter). The ingestion path uses `X-API-Key`, not login,
  so no break is expected, but it has **not been re-validated end to end**.

## 5. Architecture and security decisions to preserve

- APORIA is a modular monolith; the server is the authority for price, stock, totals and roles; money is integer paise.
- Hiding a UI element or a route guard is never the control; every protected path re-validates on the server.
- SOC-Lite stays independent: outbound authenticated HTTP only, no shared database, no personal data in events
  (account handles are keyed HMACs, never emails), `SOC_LITE_API_KEY` server-side only.
- Migrations and seeds run only through a guard that refuses non-allow-listed Neon branches (`scripts/db/guard.ts`,
  default allow-list `dev`). Production migrations belong in the release pipeline after a Neon restore point.
- SOC-Lite: the admin entrance is a UX distinction, not a security boundary; separate sign-in pages never replace
  backend authorization.
- Secrets: `.env*`, `.neon`, `.data` and (since Day 38) `.mcp.json` are git-ignored in APORIA. The repository is public.
- `origin/main` is at `4690f9d` (a one-line README edit made on GitHub after the Day 38 branch point); the feature branch has not been pushed, and nothing has been merged or rebased.
- The installed Next.js 16 differs from older versions; `AGENTS.md` (untracked) requires reading
  `node_modules/next/dist/docs/` before changing framework-level code.

## 6. Inconsistencies found while establishing this context

1. APORIA `README.md` still says "Status: Foundation milestone (Day 21)... Catalogue, cart, checkout, accounts, admin... are
   planned, not built", while its own "Demo scope" section and the code say they are built.
2. `docs/ADMIN.md` says admin orders pages show sample data "until Stage 22.9"; orders are implemented (`ORDERS.md`).
3. `docs/ARCHITECTURE.md` lists a "Today" route set and "(planned)" folders that now exist.
4. `docs/DATABASE.md`: the Neon `dev` branch was created 2026-12-08 with a 7-day TTL, so it was due to expire on
   2026-12-15. **Resolved on Day 38:** it expired and was recreated on 2026-12-15 (`br-long-surf-bit74idx`); it was extended on 2026-12-19 and now expires **2027-01-17**; the `user_status` migration is applied to it. `production` (default, never expires) exists and was not contacted.
5. `docs/DEPLOYMENT.md` mentions Razorpay test keys "later", which sits next to the no-real-payments rule; Stage 2 does
   not include a payment integration.
6. APORIA's `docs/FINAL-PROJECT-VALIDATION-REPORT.md` (limitation 9) says SOC-Lite UI sessions are in memory and a
   reload signs the user out; SOC-Lite Stage 1 changed that (the refresh cookie restores the session).
7. The Phase 7 schedule planned "Motion animations" for Day 34; SOC-Lite's sign-in motion was built with CSS only
   (`DESIGN.md`). The planned Day 35 "security regression suite" became a review plus approved fixes. Stage 1 is closed
   on its stated outcomes; recorded here so the difference is not read as an oversight.
8. The stage summary says "controlled public launch readiness" while the day plan's Day 44 says "public launch". Treat
   Day 44 as a controlled, reversible launch and decide scope before Day 43.
9. The numbering of APORIA's own history (Days 21-28) continues SOC-Lite's original 30-day plan; Phase 7 days (31+) are
   a different count of the same sequence. Use Phase 7 day numbers for new work.
10. SOC-Lite `docs/roadmap.md` has not been updated for Phase 7 (see section 3).

## 7. Deferred work and known limitations

APORIA: `docs/SECURITY.md` "Known limitations" (CSP, sign-up email enumeration, `x-forwarded-for` trust, no MFA/lockout/
CAPTCHA, no uploads, test checkout, unverified email, seed overwrites catalogue edits); the Day 27 report sections 18-19
(undetected distributed login failures L1, 404'd `/admin` scans V3, shared-address correlation, no payments/coupon events).
SOC-Lite: `docs/KNOWN-LIMITATIONS.md` and `STAGE-1-COMPLETION.md` section 9.
Open questions for Stage 2: the domain name (the APORIA name is still provisional pending domain, trademark and handle
checks), Resend account and sender domain, Vercel plan (Hobby is non-commercial), Neon production branch and backups,
whether any production data exists.

## 8. Development and Git workflow

- One complete prompt per day; autonomous execution; minimal interruptions; no unnecessary approval requests.
- Test fully before declaring done, including real browser and website checks, not just a green build.
- Day finished: implement, run relevant tests, update documentation, commit and push when authorized, consolidate into
  **one PR per batch of days** (not per day), wait for CI, merge only after required checks pass, pull `main`, verify,
  leave a clean `main`.
- Conventional Commits; commit trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; PR bodies end with the
  Claude Code attribution line. Feature branches such as `feat/day-37-...`; never rewrite history.
- APORIA commands: `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test:e2e`, `pnpm test:journeys`, `pnpm test:db`
  (guarded, Neon `dev` only); SOC-Lite: see its `docs/development.md` and the 7-job CI.
- Boundaries: never print or read `.env*`, `.neon`, `.mcp.json`, passwords, tokens or keys; no production database change
  without explicit authorization; no Docker volume deletion (`down -v` on the user's stack); no reset/clean/stash/discard
  of existing work; no production deployment, real payments or email claims without verification; never weaken a test.
  SOC-Lite auto-mode rule: no `pnpm db:migrate` on non-dev branches and no writes to `.env*` files.
