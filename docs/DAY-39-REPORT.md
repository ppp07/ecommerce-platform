# Day 39 report: build independence from the database, environment validation, auth URL and cookies

Date: 2026-12-21. Branch `feat/day-37-production-readiness-audit` (HEAD `055252c` at the start). **Nothing is committed,
pushed, merged or deployed.** No Neon branch was changed and no migration was run; the only external database the tests
touched is the allow-listed Neon `dev` branch, through the project's own guard (section 6). Local `main` is behind
`origin/main` by one commit (`4690f9d`, a one-line `README.md` edit made on GitHub); it was inspected, not merged.

## 1. Executive summary

| Finding | Status after Day 39 |
|---|---|
| **F1** build needs a reachable, migrated, seeded database | **Closed in code and by tests.** `pnpm build` succeeds with no environment at all and with an unreachable database, pre-renders no catalogue content, and leaks no secret into the output. Mutation-checked |
| **F3** no central environment validation | **Implemented and tested** (`src/lib/env`). Not every variable is routed through the typed accessor yet (section 8) |
| **F2** auth base URL and secure cookies depend on optional variables | **Closed in code and unit-tested against the real Better Auth instance.** **Not verified over real HTTPS on a real deployment**: that is Day 42 |

The application is still **not ready to deploy** (no Vercel project, no domain, no real email, SOC-Lite not deployed,
the preview has never been tested). Day 39 removed three blockers, not all of them.

## 2. Original findings (Day 37 report, unchanged there)

- **F1 (High).** `generateStaticParams` read the catalogue at build time; with `DATABASE_URL` unset the build failed on
  `/account` and `/admin`; with an unreachable URL it failed on `/products/[slug]` (P1001). A database outage or an
  unseeded Preview branch would fail the deploy, and the build baked catalogue state into HTML.
- **F2 (High).** `baseURL` came from `BETTER_AUTH_URL`, else `https://$VERCEL_URL`; with neither set the cookie had no
  `Secure` flag, and Origin checks and email links used the wrong host. `AUTH_TRUSTED_ORIGINS` was unvalidated.
- **F3 (Medium).** Variables were read ad hoc; only the auth secret was checked in production, and only on first use.
  `metadataBase` silently defaulted to `http://localhost:3000`.

## 3. Root causes

Reproduced first in a hermetic copy of the project (no `.env*`, no environment variables):

1. **Three separate build-time reads, not one.** (a) `(store)/layout.tsx` calls `getAllProducts()`, so **every** store page
   read the catalogue at build; (b) `products/[slug]` also did so in `generateStaticParams`; (c) the protected layouts
   (`/account`, `/admin`) call `getCurrentUser()`, which **constructed the auth instance before calling `headers()`**.
   Constructing it needs the secret and the database client, and because `headers()` had not yet been called, Next.js
   tried to prerender a private page. That is what failed with no environment. Fixing only the product pages would not
   have been enough.
2. **Silent defaults.** `useSecureCookies` was derived from "does the URL start with https" with the URL optional, so
   a missing variable meant a weaker cookie rather than an error. `VERCEL_URL` was accepted on production, where it is
   the per-deployment host rather than the domain.
3. **No single place** knew what "valid" meant, so nothing could refuse at start.

## 4. Implementation

### F1: a build that needs nothing
- `src/modules/catalog/repository.ts`: `loadCatalogue()` now calls `connection()` first. Every route that shows the
  catalogue renders per request, whether or not `DATABASE_URL` happens to be set at build, so nothing is baked from a
  database **or from the seed**. The 300 s tagged `unstable_cache` is unchanged, so database load stays bounded. It also
  calls `getEnv()`, so a production server without `DATABASE_URL` throws instead of serving seed data.
- `src/lib/auth/session.ts`: `getCurrentUser()` awaits `headers()` **before** `getAuth()` (commented: do not reorder).
- `src/app/(store)/products/[slug]` and `collections/[slug]`: `generateStaticParams` and `dynamicParams` removed.
  **A first attempt, `generateStaticParams = () => []`, broke every product page at runtime** (`DYNAMIC_SERVER_USAGE`: Next
  treats it as ISR and the first request then calls `connection()` inside a static render). The storefront e2e suite
  caught it (6 failures); a route with no `generateStaticParams` is the correct form.
- `src/lib/db.ts`: unchanged in behaviour (already lazy); pool size now comes from the validated config.
- Not changed, deliberately: no mock mode, no build-time fallback, no `try/catch` around database reads. Runtime database
  failures still surface as HTTP 5xx.

### F3: central validation
- `src/lib/env/validate.ts`: a **pure** `validateEnv(env)` returning `{ ok, issues, warnings, value }`; issues carry the
  variable **name and the problem, never the value** (tested with canary values). `resolveEnv` throws
  `EnvValidationError`. Modes are derived, never configured: `development`, `local-production` (a production build on a
  loopback address with no `VERCEL_ENV`: CI, `pnpm start`, Playwright) and strict `production`.
- `src/lib/env/index.ts`: cached `getEnv()` (never throws during `next build`), `assertRuntimeEnv()`.
- `src/instrumentation.ts`: runs the check when a server starts (skipped during the build).
- `scripts/env/check.ts`, `pnpm env:check [--production] [--no-file]`: same rules, prints names only.
- Consumers moved to the typed config: `auth/server.ts`, `db.ts` (pool size), `app/layout.tsx` (`metadataBase`).
- Rules: see section 5. Only `NEXT_PUBLIC_SITE_URL` may be browser-exposed; any other `NEXT_PUBLIC_` name that looks like a
  secret is an error, and a test walks every `"use client"` file to prove none imports server configuration or reads a
  server variable.
- `.env.example`: placeholders and required / feature / optional legend only; no value that works.

### F2: auth URL and cookies
- Base URL: `BETTER_AUTH_URL` is required in production, https, origin only (no path, query or credentials). `VERCEL_URL`
  is used **only on a Vercel Preview** and only when `BETTER_AUTH_URL` is unset; never on production.
- `useSecureCookies` is computed from the mode, not guessed: true in every production deployment except a loopback
  address. The real instance yields `__Secure-aporia.session_token`, `Secure; HttpOnly; SameSite=Lax`, **no `Domain`**
  (host-only; sibling subdomains never receive it; `crossSubDomainCookies` is not used).
- Trusted origins are parsed and normalised; wildcards are an error in production; strict production requires https.
- A missing or malformed value makes `createAuth()` throw (naming the variable). `proxy.ts` already reads both cookie
  names (Better Auth's `getSessionCookie` handles the `__Secure-` prefix).
- `createAuth` is now exported so tests can build the real instance.

### Files changed
Modified: `.env.example`, `.github/workflows/ci.yml`, `README.md`, `docs/AUTH.md`, `docs/DATA-ARCHITECTURE.md`,
`docs/DATABASE.md`, `docs/DEPLOYMENT.md`, `docs/SECURITY.md`, `package.json`, `playwright.config.ts`,
`src/app/(store)/collections/[slug]/page.tsx`, `src/app/(store)/products/[slug]/page.tsx`, `src/app/layout.tsx`,
`src/lib/auth/server.ts`, `src/lib/auth/session.ts`, `src/lib/db.ts`, `src/modules/catalog/repository.ts`,
`tests/helpers/global-teardown.ts`.
New: `src/instrumentation.ts`, `src/lib/env/validate.ts`, `src/lib/env/index.ts`, `scripts/env/check.ts`,
`tests/unit/env.spec.ts`, `tests/unit/auth-cookies.spec.ts`, `tests/build/build-without-db.spec.ts`,
`docs/DAY-39-REPORT.md`; `docs/PHASE-7-CONTEXT.md` updated.
No lockfile or dependency change. No `.env*` file was read or written.

## 5. Environment variables (names only)

**Required by a production server** (it refuses to serve, per request, without them):
`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_SITE_URL`.
- `BETTER_AUTH_SECRET`: 32+ characters, not a development or placeholder value.
- `BETTER_AUTH_URL`, `NEXT_PUBLIC_SITE_URL`: https origins (no path). `NEXT_PUBLIC_SITE_URL` must also be present **when the app is built**.

**Feature-dependent** (all unset is valid; partial is an error in production):
- Email: `RESEND_API_KEY` **and** `EMAIL_FROM` together. Neither set = no real delivery (warned, never claimed).
- SOC-Lite: `SOC_LITE_URL` **and** `SOC_LITE_API_KEY` together (https), plus `SOC_PSEUDONYM_SECRET` (32+) when reporting is on; `SOC_LITE_ENABLED=0` switches validation off.
- `CRON_SECRET`: 16+ characters if set (a shorter one silently disables the drain endpoint).

**Optional**: `AUTH_TRUSTED_ORIGINS` (https origins, no wildcards in production), `DATABASE_POOL_MAX` (1 to 100),
`SOC_LITE_ENV`, `SOC_LITE_TIMEOUT_MS`, `SOC_OUTBOX_MAX_PENDING`.

**Rejected in production**: `EMAIL_OUTBOX=1`; any wildcard trusted origin; a loopback URL on a Vercel deployment.

**Provided by the platform / tooling, not by you**: `NODE_ENV`, `VERCEL_ENV`, `VERCEL_URL`.
**Release step or CLI only (not runtime)**: `DATABASE_URL_UNPOOLED`, `NEON_BRANCH`, `DB_ALLOWED_BRANCHES`,
`ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD`. **Reserved, unused**: `RAZORPAY_*`.

## 6. Tests and exact results

| Command | Result |
|---|---|
| `pnpm test:unit` | **42 passed** (34 environment rules, 8 real-Better-Auth cookie and URL tests). No server, no database, no credentials |
| `pnpm test:build` | **6 passed**, ~44 s: no `.env` in the copy; build with **no environment**; build with an **unreachable database** and canary secrets (none reaches `.next`, none printed); prerender manifest holds only `/_global-error`, `/_not-found`, `/favicon.ico` and no HTML contains a seed product; at runtime the unreachable database gives HTTP 5xx with **no** `DYNAMIC_SERVER_USAGE`, no seed data and no credential in the response or log, while `/account` still redirects; a strict production server with missing configuration logs the variable names and answers 5xx everywhere |
| Mutation check | Reverting `connection()` and the `generateStaticParams` change makes the unreachable-database build test fail with `P1001`; both files restored (diff checked) |
| `pnpm lint` | clean (0 errors, 0 warnings) |
| `pnpm typecheck` | clean |
| `pnpm build` | passes (real repository) |
| `pnpm test:e2e` (desktop and mobile) | **127 passed, 5 skipped** (viewport-conditional tests, as before), 0 failed. First attempt had 6 failures: the `DYNAMIC_SERVER_USAGE` regression above, fixed |
| `pnpm test:db` (Neon `dev`, guarded) | **65 passed, 1 skipped**, exit 0 |
| `pnpm test:journeys` (Neon `dev`) | **62 passed, 63 skipped** (the SOC, attack and incident lab suites need their own flags and receivers), exit 0 |
| `pnpm test:soc` (in-process mock receiver) | **6 passed** (validates a loopback `http` SOC URL under the new rules) |
| `pnpm audit --prod --audit-level=high` | no known vulnerabilities (a weak signal, see the Day 38 report) |

Environment note: the first e2e run failed 100+ tests because Playwright's Chromium build for this version was not
installed on this machine; it was installed with `pnpm exec playwright install chromium` (a user-level cache, not the
repository).

Not run: **gitleaks** (not installed here, and starting Docker for it was out of scope). New test fixtures use
low-entropy repeated strings so that the default `generic-api-key` rule should not match, but this is **unverified** until
the CI `secrets` job runs. **actionlint** was also unavailable, so the new CI job is unlinted.

## 7. Security implications and trade-offs

- **Gain:** a production server can no longer run with a non-`Secure` session cookie, a wrong-host email link, a wildcard
  trusted origin, a placeholder secret, the development secret, seed data in place of a database, or the file mail outbox.
  Errors name variables and never print values; nothing secret is exposed to the browser or the build output (canary tests).
- **Cost: the storefront is now server-rendered per request**, not served as static HTML. Catalogue reads stay cached
  (300 s, tag-invalidated), but the CDN no longer serves ready-made pages, and a database outage that outlasts the data
  cache now makes the storefront fail instead of serving old HTML. This was **not benchmarked**. It was the honest price of
  a build that does not need data; the alternative (build-time fallback data) would bake fake content.
- **Bonus, not implemented:** a nonce-based CSP no longer costs static generation for catalogue pages. `docs/SECURITY.md`
  limitation 1 now says so. A later day could remove `'unsafe-inline'`.
- Authorization is untouched: the proxy gate is still optimistic, every protected path still re-checks on the server, and
  reordering `getCurrentUser()` only makes it dynamic earlier.
- Cookie `Domain` is never set; if a future design needs cookies across subdomains it must be a deliberate change.

## 8. Remaining limitations (not closed)

1. **Startup failure does not stop the process.** Next.js logs an instrumentation error and keeps listening, so the
   guarantee is "every request fails closed" (tested), not "the server exits". A platform health check is the right place
   to catch it; none exists (Day 41).
2. **Not all variables go through the typed accessor.** Email, SOC-Lite (`socConfig`), the drain route, the pseudonym key
   and `build.ts` still read `process.env` directly. They are validated, but the code paths are not unified. The pseudonym
   key still has a last-resort development string that strict validation makes unreachable in production.
3. **`NEXT_PUBLIC_SITE_URL` is baked into the few static pages** (`_not-found`, icons) at build and cannot be verified at
   runtime; Day 41 must set it for the build too.
4. **Real HTTPS behaviour is untested**: no browser has signed in over TLS with a `__Secure-` cookie. Unit tests prove what
   Better Auth will emit; a Vercel preview must prove the browser accepts it, and that preview aliases are trusted (Day 42).
5. **The new CI job has not run on GitHub** (nothing is pushed), and has not been linted.
6. **`pnpm env:check` was not run against `.env.local`** (environment files are off limits). The e2e, journey and SOC runs
   loaded it in production mode without a validation error, which is the strongest evidence available; run
   `pnpm env:check` once yourself.
7. **The Phase 7 plan's original Day 39 topics are not done:** Neon branch policy for preview, pooling review, backup /
   restore plan and the audit-log pruning job (Day 37 F9). This day was scoped to F1 to F3 by its own brief.
8. **Routes that need a database at runtime:** every store page (the layout loads the catalogue), `/api/health/catalogue`,
   all auth, account, cart, checkout and admin routes. Routes that work with no database: the optimistic redirects in
   `proxy.ts`, `/api/auth/ok`, the static not-found page and favicon. The documented development-only seed fallback remains
   for `DATABASE_URL`-less development.
9. A leftover production-mode run left no process behind; temporary build copies were removed by the tests themselves.

## 9. Deployment readiness impact

Removed: build-time database dependency (a Vercel build with no data and no secrets now works), silent-default auth URL
and cookie behaviour, unvalidated configuration. Still blocking: no Vercel project or domain; preview untested; real email
unconfigured; SOC-Lite not deployed (APORIA would launch unmonitored, F13); Dependabot alerts disabled on the repository;
branch protection unverified; no rollback plan; HSTS `includeSubDomains` decision (F11) pending.

## 10. Recommended Day 40

1. Review and commit Day 39 (after you approve), then decide how to bring `origin/main` (`4690f9d`) in: rebase or merge.
2. Push the branch so the three CI jobs added or changed since Day 38 actually run (`secrets`, `dependencies`,
   `build-independence`); fix whatever gitleaks or the new job reports.
3. Then the planned Day 40 content (build quality: accessibility, mobile, SEO, images) with one addition: measure the
   per-request cost of the now-dynamic storefront (response time with a warm and a cold data cache) and decide whether a
   nonce-based CSP should land at the same time.
4. Keep Neon branch policy, backups and the pruning job (item 7) on the list for Day 41 with the Vercel preview.
