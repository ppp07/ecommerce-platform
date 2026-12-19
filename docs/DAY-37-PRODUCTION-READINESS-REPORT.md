# Day 37: APORIA production readiness audit

Date: 2026-12-19. Baseline: `main` at `6b50d9d`, branch `feat/day-37-production-readiness-audit`.
Scope: codebase, dependencies, architecture and production configuration. **Read-only for the application:** no
application code, configuration, migration or database was changed, and no Neon, Vercel or other cloud service was
contacted. `.env.local`, `.neon` and any credential were never opened. Dynamic checks ran in a throwaway `git worktree`
(no `.env.local`) against a throwaway local `postgres:17` container, both removed afterwards.

**Verdict: not ready to deploy yet, and the gaps are specific and fixable.** The application logic and its security
controls are in good shape and the full test suite passes today. What is missing is almost all production plumbing:
environment validation, a deployment that has never been built on Vercel, real email, monitoring, error pages, legal
pages and account-disable capability. Findings are listed by priority in section 3; Days 38 to 43 carry them.

## 1. What was checked and how

| Area | Method | Result |
|---|---|---|
| Source layout | 191 TypeScript files read by structure; routes, Server Actions and API handlers enumerated | 4 API routes, 5 `use server` modules, 7 admin pages |
| Authorization coverage | Every Server Action and protected page traced to its guard | Complete (section 2.1) |
| Injection and unsafe sinks | grep for raw SQL, `eval`, `child_process`, `dangerouslySetInnerHTML`, `console.*` | Clean (section 2.2) |
| Dependencies | `pnpm audit --prod`, `pnpm audit`, `pnpm outdated` | Production clean; one dev-tooling advisory (F7) |
| Static checks | `pnpm lint`, `pnpm typecheck` on a clean checkout | Both clean |
| Production build | `pnpm build` on a clean checkout, three database conditions | Passes only with a reachable, migrated, seeded database (F1) |
| Full suites on a clean checkout | throwaway Postgres 17, migrations and seed applied, `CI=true`, throwaway auth secret | All pass, identical to the Day 27 counts |
| Migrations | read all six SQL files; grep for destructive statements | None destructive |
| Configuration | `next.config.ts`, `src/proxy.ts`, `src/lib/auth/server.ts`, `src/lib/db.ts`, `.env.example` (names only), `.github/workflows/ci.yml` | Findings F1 to F4, F11, F12 |
| Git ignore and tracked files | `git ls-files` and `git check-ignore` by name only | No secret-named file tracked; `.mcp.json` not ignored (F6) |

Test results on today's code (clean worktree, throwaway database):

| Suite | Result |
|---|---|
| `pnpm lint`, `pnpm typecheck` | clean |
| `pnpm build` (with migrated and seeded database) | success, 58 pages |
| `pnpm test:e2e` (desktop and mobile) | 127 passed, 5 skipped by design |
| `pnpm test:db` | 56 passed |
| `pnpm test:journeys` | 57 passed, 63 lab-only skipped by design |
| Lab suites (attack simulation, incident lifecycle, final demo, SOC-Lite end to end) | **not re-run** (need the SOC-Lite lab stack; see F13) |

## 2. What is sound (verified in code today)

### 2.1 Authorization
- All 7 admin Server Actions call `authorize(<named permission>)` before any work. Account actions use `assertUser()`,
  cart actions use `assertUser()` through a shared wrapper and order placement uses `assertVerifiedUser()`. `confirmEmail` is deliberately
  unauthenticated and is protected by a single-use hashed token.
- Every protected page and layout (8 customer-side page files, 7 admin page files, the admin overview and the admin layout) and the one admin API route call a `require*` or `assert*` helper that re-reads the session from
  the database. The admin layout and overview call `requireStaffPage()`; customers get a 404. `src/proxy.ts` only checks
  for a cookie and says so; it is not relied on.
- `role` is `input: false` and forced to `CUSTOMER` in the user-create hook; there is no public admin registration.

### 2.2 Unsafe sinks and data access
- Raw SQL: 12 uses, all tagged templates or `Prisma.sql` with bound parameters; no `*Unsafe` calls.
- One `dangerouslySetInnerHTML` (`product-art.tsx`), fed by SVG generated from fixed internal values.
- No `eval`, `new Function` or `child_process` in `src`. `console.*` is used in three places and none logs a secret or an
  email body (the development log line names the recipient and is disabled in production).
- All six migrations are additive (`CREATE`, `ALTER ... ADD`); none contains `DROP`, `TRUNCATE` or data deletion.
- The migration and seed guard (`scripts/db/guard.ts`) refuses any non-local database unless an allow-listed Neon branch
  is declared; `production`, `prod`, `main` and `master` can never pass. It printed branch names only.
- Production secrets have a fail-closed path for the auth secret: below 32 characters in production it throws.

### 2.3 Security headers and exposure
Production CSP (with the documented `'unsafe-inline'` trade-off), HSTS, `X-Frame-Options: DENY`, `nosniff`, referrer and
permissions policy, `X-Powered-By` removed, the `/dev/outbox` page and `readOutbox()` disabled in production, the
SOC-Lite drain route answers 404 without a 16+ character `CRON_SECRET` and compares secrets in constant time. `/.env`,
`/.git/config` and `/prisma/schema.prisma` are not served (tested).

## 3. Findings

Severity is the effect on a **public launch**, not on the current development environment. "Confirmed" means observed
by running something; "from code" means read from the source and not exercised at runtime.

| # | Sev | Finding | Evidence | Planned |
|---|---|---|---|---|
| F1 | High | **The production build needs a reachable, migrated, seeded database.** `generateStaticParams` reads the catalogue at build time. With `DATABASE_URL` unset the build fails on `/account` and `/admin` ("DATABASE_URL is not set"); with an unreachable URL it fails on `/products/[slug]` (P1001). `src/lib/auth/server.ts` says importing it never needs a database, which is not true of the build. On Vercel, a database outage or an unseeded Preview branch makes the deploy fail, and the build bakes in catalogue state | Confirmed (three build runs) | Day 39 (Neon, preview branches), Day 41 (build env); consider a build that tolerates a missing database |
| F2 | High | **Auth base URL and secure cookies depend on two optional variables.** `baseURL` comes from `BETTER_AUTH_URL`, else `https://$VERCEL_URL` (the per-deployment host, not the custom domain). If neither is set the cookie is created without `Secure` (`useSecureCookies` is derived from the URL), and Origin checks and email links use the wrong host. Preview aliases also differ from `VERCEL_URL`. `AUTH_TRUSTED_ORIGINS` must list every host that serves the site | From code | Day 41: set `BETTER_AUTH_URL` and `AUTH_TRUSTED_ORIGINS` per environment, and fail production startup if they are missing |
| F3 | Medium | **No central environment validation.** Required variables are read ad hoc across the code; only the auth secret is checked in production, and only on first use, not at boot. A missing `DATABASE_URL`, `BETTER_AUTH_URL` or `NEXT_PUBLIC_SITE_URL` surfaces as a runtime error or a silent default (`metadataBase` falls back to `http://localhost:3000`) | From code | Day 41: one validated env module plus a readiness check |
| F4 | Medium | **No error handling or monitoring layer.** No `error.tsx`, `global-error.tsx`, `loading.tsx` or `instrumentation.ts`; no error tracking, request IDs or alerting; logs are `console` only; the only health route is `/api/health/catalogue`, which hits the database on every call, is unauthenticated and unthrottled, and discloses record counts | Confirmed (file search) | Day 40 (error pages), Day 41 (monitoring, health) |
| F5 | Medium | **Accounts cannot be disabled.** The `User` model has no status flag and the admin console lists customers read-only. A compromised or abusive customer or staff account can only be handled with `pnpm admin:promote` (ends sessions, changes role) or direct database work. No lockout per account either (documented) | Confirmed (schema, admin pages) | Decide on Day 38; a status flag needs a migration (Day 39) |
| F6 | Medium | **Repository hygiene gaps.** CI has no secret scan and no dependency audit (SOC-Lite has gitleaks; APORIA does not). No Dependabot. `.mcp.json` is not in `.gitignore` (the file does not exist today, but if one is created it could be committed). Git history has not been scanned for secrets (Day 38) | Confirmed | Day 38 |
| F7 | Low | **Dependencies.** `pnpm audit --prod`: no known vulnerabilities. `pnpm audit` (all): one high advisory, `effect <= 3.22.0` (ReDoS in `Schema.TemplateLiteral`), reached through `prisma > @prisma/config` and not reported by `--prod`; Prisma's own tooling, not application input. Patch updates are available (Next.js 16.5.1 to 16.5.3, Playwright 1.65.2 to 1.66.1, `eslint-config-next`, Tailwind 4.3.3 to 4.3.5). Not applied: a framework patch must be followed by a full retest | Confirmed | Day 38 triage; apply with the full suite before Day 43 |
| F8 | Medium | **Launch content and SEO.** Only `/privacy` exists: no terms of sale, shipping and returns, refund, contact or grievance information, or seller details (legal requirements for Indian e-commerce need professional confirmation). No `robots.txt`, sitemap, Open Graph images or manifest; the whole site is `noindex` | Confirmed (route list, layout) | Day 40; legal review is the owner's |
| F9 | Low | **No cleanup of expired rows.** Only the SOC outbox is pruned. Expired sessions, rate-limit rows and verification tokens accumulate | Confirmed (grep for deletes) | Day 39 or later |
| F10 | Low | **Client IP trust.** Rate limiting and event context use the first `x-forwarded-for` entry. Correct on Vercel only if the platform overwrites the header (documented in `SECURITY.md`); not yet verified on a real deployment | From code | Day 42: test on the preview |
| F11 | Low | **HSTS** is `max-age=63072000; includeSubDomains` once the site is on HTTPS. Browsers will refuse plain HTTP for every subdomain of the apex for two years, which matters if other subdomains are used for something else. `preload` is not set (correct) | From code | Decide before Day 44 |
| F12 | Info | **No scheduler for the SOC outbox drain.** `/api/internal/soc/drain` exists but there is no `vercel.json` or cron. Delivery happens only after requests that produce events | Confirmed | Day 41 (only relevant once SOC-Lite is deployed) |
| F13 | Info | **Integration state at launch.** SOC-Lite is not deployed until Stage 3, so production APORIA must run with the integration off (`SOC_LITE_URL` unset: nothing is sent or queued, verified in `emit.ts` and `.env.example`). The integration was last validated against SOC-Lite `9825730`; SOC-Lite has since changed (Stage 1) and the lab suites were not re-run today. APORIA will have no security monitoring on launch day | Confirmed (config); lab re-run pending | Decide before Day 44 |
| F14 | Info | **Build needs Internet access** to fetch Google Fonts (`next/font/google`); self-hosted in the output | Observed | Note for Vercel |

Documentation drift found (not defects, listed in `docs/PHASE-7-CONTEXT.md` section 6): stale `README.md` status, stale
`ADMIN.md` and `ARCHITECTURE.md` text, and `DATABASE.md`'s Neon `dev` branch expiry of 2026-12-15.

## 4. Production configuration inventory

Names only. "Required" means the production deployment is broken or unsafe without it.

| Variable | Scope | Production | Notes |
|---|---|---|---|
| `DATABASE_URL` | server, **also build** | required | Pooled Neon URL. The build queries it (F1) |
| `DATABASE_URL_UNPOOLED` | migrations only | release step | Direct URL for `prisma migrate deploy`; never used by the running app |
| `DATABASE_POOL_MAX` | server | optional | Default 10; keep below the Neon pooler limit |
| `BETTER_AUTH_SECRET` | server | required | 32+ random characters, different per environment |
| `BETTER_AUTH_URL` | server | required (F2) | The public https origin |
| `AUTH_TRUSTED_ORIGINS` | server | required for aliases | Comma-separated exact origins |
| `NEXT_PUBLIC_SITE_URL` | public | required | Canonical URL for metadata |
| `RESEND_API_KEY`, `EMAIL_FROM` | server | both required for real email | Unverified; without them nothing is sent |
| `EMAIL_OUTBOX` | server | **must be unset** | Writes message files, tokens included, to disk |
| `SOC_LITE_URL`, `SOC_LITE_API_KEY`, `SOC_LITE_ENV`, `SOC_LITE_ENABLED`, `SOC_LITE_TIMEOUT_MS`, `SOC_OUTBOX_MAX_PENDING`, `SOC_PSEUDONYM_SECRET`, `CRON_SECRET` | server | leave unset at launch (F13) | `SOC_PSEUDONYM_SECRET` must be set before the integration is enabled; changing it later changes every account handle |
| `NEON_BRANCH`, `DB_ALLOWED_BRANCHES` | tooling | never in Vercel | Local tooling guard only |
| `RAZORPAY_*` | server | **do not set** | Reserved; no payment integration exists |

Release steps that the repository does not yet automate: applying migrations (`prisma migrate deploy` with the direct
URL), seeding or loading real catalogue data (the seed overwrites catalogue edits, so it is not a production step),
creating the first admin (`pnpm admin:bootstrap`, which is guarded to non-production branches by design and needs an
explicit, owner-approved procedure for production).

## 5. Architecture assessment

- **Modular monolith with clear boundaries.** Routes are thin; domain logic is in `src/modules/*`; the SOC client is a
  single outbound path. This suits a single serverless deployment.
- **State.** All durable state is PostgreSQL; sessions, rate limits and the SOC outbox are database-backed, which is the
  right choice for serverless instances. There is no in-memory state that matters across requests.
- **Serverless fit.** Pooled Neon connection with an adapter; `DATABASE_POOL_MAX` per instance; connection pressure
  should be measured on the preview (Day 42), not assumed.
- **Caching.** Catalogue is cached and tag-invalidated; the product pages are statically generated with
  `dynamicParams = true`, so products published later render on demand.
- **Weak points.** Build-time database dependency (F1); no observability (F4); no account-disable path (F5); the
  integration's only delivery trigger is request traffic (F12).

## 6. What this audit did not do

- No Git-history secret scan (Day 38), no dependency or licence deep review beyond `pnpm audit`.
- No Neon inspection: whether the `dev` branch still exists, what a production branch holds, backup and restore state
  (Day 39).
- No deployment, DNS, Vercel or Resend verification (Days 41 to 44). Real email and payments remain unverified/absent.
- No accessibility, mobile, SEO or performance measurement (Day 40).
- The lab suites that need SOC-Lite were not re-run.

## 7. Recommended order for the next days

1. **Day 38:** secret and Git-history scan; decide F5 (disable capability) and F6 (CI scan, Dependabot, `.gitignore`);
   triage F7; review API routes and admin flows for abuse cases not yet covered.
2. **Day 39:** Neon branches, pooling and backups; the migration for any status flag; pruning job (F9); resolve F1's
   build-time dependency.
3. **Day 40:** error pages, SEO, legal pages (F4, F8), image and mobile checks.
4. **Day 41:** validated env module, health endpoint, monitoring, Vercel preview with the F2 variables; email only if the
   owner provides a Resend account and domain.
5. **Days 42 to 44:** preview tests (including F10), rollback plan, release checklist, then the decision on F11 and F13
   before any production deployment.

Decisions only the owner can make: the domain name, a Resend account and sender domain, the Vercel plan (Hobby is
non-commercial), who is legally responsible for the legal pages, and whether launching without SOC-Lite monitoring (F13)
is acceptable.
