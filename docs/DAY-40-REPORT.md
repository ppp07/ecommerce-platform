# Day 40 report: storefront performance, nonce-based CSP, browser hardening

Date: 2026-12-21. Branch `feat/day-37-production-readiness-audit`, on top of the uncommitted Day 39 work. **Nothing is
committed, pushed, merged or deployed.** No migration was run; the database tests and benchmark touched only the allow-listed
Neon `dev` branch (read-only for the benchmark and the new equivalence test). Raw measurements are in
`docs/day-40-evidence/` (JSON).

## 1. Summary

| Area | Result |
|---|---|
| Warm storefront rendering | Already fast and database-free: **p50 5 to 10 ms, about 0 database transactions per request** (Day 39 build). Nothing to fix, and nothing was changed that could make it worse (re-measured: within noise) |
| Cold catalogue read (cache empty) | **About 1.3 s to about 0.8 to 1.0 s**, 7 to 5 database transactions, by issuing five independent reads in parallel; concurrent cold requests now share one read |
| Payload | 58 to 236 KB of HTML per page (13 to 21 KB gzipped); not reduced (section 4) |
| CSP | **Nonce-based, no `unsafe-inline` and no `unsafe-eval` for scripts**; one documented exception, `style-src-attr 'unsafe-inline'`. 128-bit per-request nonce on every script of every page including the 404. Verified in a real browser, with attack simulations |
| CSP cost | About 0 to 1 ms at p50 and about 1.2 KB of HTML per page |
| Tests | 70 unit, 6 build, 155 e2e (28 new CSP), 66 db, 62 journeys, 6 SOC: all passing (section 7) |

## 2. Performance

### Method and limits (read before trusting any number)
`pnpm perf:bench` (`scripts/perf/bench.ts`): production build served by `next start`; per page 1 warm-up then **30 sequential
requests**; time to first byte (headers) and last byte; raw and gzip HTML size; plus 8 concurrent clients on `/shop`.
Database transactions come from `pg_stat_database` on the Neon `dev` branch (read-only SELECTs, 3.5 s flush wait, the script's
own reads subtracted). Cold runs delete `.next/cache/fetch-cache` first (Next persists the data cache on disk) and restart.
Limits: **one laptop** runs the browser-less client, the server and a WAN link to Neon; 25 products; no CDN; Vercel's
serverless cold starts and shared data cache differ; the database counter is per database and only approximate (the 8-client
cold run reported 3 transactions, which is below the 5 queries a load needs, so treat transaction counts as indicative);
the **"before" cold number is one sample** (the after numbers are 4 to 7). Warm differences under about 2 ms are noise.

### Baseline (Day 39 build)
| Page | TTFB p50 / p95 (ms) | HTML raw / gzip (bytes) | DB tx per request |
|---|---|---|---|
| `/` | 8.1 / 21.4 | 146,036 / 21,063 | 0.2 |
| `/shop` | 9.3 / 21.8 | 236,142 / 21,257 | 0 |
| `/products/wireless-anc-headphones` | 6.1 / 15.7 | 102,089 / 17,097 | 0 |
| `/collections/audio` | 7.3 / 14.2 | 98,149 / 16,056 | 0.1 |
| `/search?q=keyboard` | 5.1 / 15.5 | 72,035 / 14,453 | 0 |
| `/gadget-match`, `/login`, `/privacy` | 5.4, 6.0, 4.9 / 12.7, 12.5, 9.1 | 62,312, 57,809, 59,838 | 0 |
| 8 concurrent clients, `/shop` | 101.3 requests per second | | |
| **Cold**, 1 request | **1,312 ms** | | 7 |
| **Cold**, 8 simultaneous | 1,028 to 1,198 ms | | 15 (about two full loads) |

### Findings
- **The Day 39 worry was mostly unfounded for warm traffic.** The 300 s tagged cache means a warm render costs no database
  work, and `cache(loadCatalogue)` already de-duplicates the layout, page and metadata reads within a request. There is no
  repeated-query problem to remove.
- **The cost is the cache miss:** the read was one `product.findMany` with four nested relations, which Prisma ran as about six
  sequential queries (about 1.1 s of the 1.3 s on this link).
- **Payload:** the store layout serialises the whole catalogue (about 25 KB of the 45 to 52 KB RSC payload on every page) so
  client components (wishlist, recommendations, quick view) can look products up.

### Optimisations
1. **Five parallel flat reads, joined in memory** (`repository.ts`, pure mapper in `map.ts`). Cold: 1,312 ms to
   827, 901, 990, 1,067 ms (mean about 950; about 25 to 35 % faster); transactions 7 to 5. Prisma's `relationLoadStrategy: "join"`
   would be one query but is a **preview feature** in this version, so it was not used.
2. **In-flight de-duplication** of concurrent cache misses. 8 simultaneous cold requests: 15 transactions to the indicative 3,
   wall time 1.2 s to 0.95 s.
3. **Not done, deliberately (safer option chosen):** no longer cache window, no per-product caching, no `stale-while-revalidate`
   changes. Displayed stock and price keep their existing bound (at most 300 s stale, refreshed immediately by `updateTag` when an
   order or an admin edit commits). Checkout and order placement still validate stock and price atomically in the database;
   the cache only affects what is displayed. The 9 KB (about 2 KB gzipped) of description/spec text in the client payload was
   **not** trimmed: quick view needs it, and a lazy-load would be a behaviour change for a small gain.
- Correctness evidence: `tests/unit/catalogue-map.spec.ts` (9: stock = on hand minus reserved and never negative; a missing
  inventory row is "not stocked"; matching by id not position; prices exact; image and spec order by `position`; no cross-product
  leakage) and `tests/db/catalogue-read.db.spec.ts`: on the real dev data the new flat read equals the old nested-include read
  product by product (order, collection, stock, price, compare-at, images, specs). The e2e baseline test (every product's
  name and INR price) and the order and stock journeys also pass.

### After
| Page | TTFB p50 / p95 (ms), parallel reads | with CSP | HTML raw (bytes), with CSP |
|---|---|---|---|
| `/` | 8.0 / 21.4 | 8.6 / 21.6 | 147,997 (+1,961) |
| `/shop` | 9.7 / 21.5 | 10.2 / 18.5 | 237,389 (+1,247) |
| product | 6.0 / 13.7 | 6.5 / 13.6 | 103,364 (+1,275) |
| `/collections/audio` | 5.7 / 15.0 | 6.4 / 14.9 | 99,419 (+1,270) |
| `/search?q=keyboard` | 5.0 / 11.8 | 5.7 / 12.4 | 73,295 (+1,260) |
| `/gadget-match`, `/login`, `/privacy` | 4.8, 5.0, 4.9 / 16.2, 11.5, 11.0 | 6.1, 5.2, 4.9 / 18.8, 12.9, 10.8 | +1,203, +1,252, +1,137 |
| 8 concurrent, `/shop` | 104.3 rps | 99.7 rps | |
| Cold, 1 request | 827 to 1,067 ms | **793, 792, 832 ms** | |
Gzip size is unchanged (about +100 bytes). The nonce makes every page unshareable by a CDN (`no-store`), which was already the
case after Day 39.

## 3. Content-Security-Policy

Implemented in `src/lib/security/csp.ts` (pure: nonce generator and policy builder) and `src/proxy.ts` (sets it on the request
for Next.js to stamp scripts, and on the response for the browser; the auth gate is unchanged). The old static CSP in
`next.config.ts` was removed (two policies would intersect and keep the weak one's reporting noise).

| Directive (production) | Value | Why |
|---|---|---|
| `default-src` | `'self'` | fallback |
| `script-src` | `'self' 'nonce-…' 'strict-dynamic'` | only nonce-bearing scripts and what they load; no `unsafe-inline`, no `unsafe-eval`, no host list |
| `style-src` | `'self' 'nonce-…'` | `<style>` and stylesheets need the nonce |
| `style-src-attr` | `'unsafe-inline'` | **the one exception**: server-rendered `style="…"` attributes (product tile colours, art) cannot carry a nonce. Attributes cannot run script; inline `<style>` elements stay blocked |
| `img-src` | `'self' data: blob:` | local images, inline SVG, previews |
| `font-src`, `connect-src`, `media-src`, `manifest-src`, `worker-src` | `'self'` | nothing third-party exists |
| `frame-src`, `object-src` | `'none'` | |
| `base-uri`, `form-action` | `'self'` | |
| `frame-ancestors` | `'none'` | with `X-Frame-Options: DENY` |
| `upgrade-insecure-requests` | only when the derived mode is strict production (a real https deployment) | it would break `http://localhost` production testing |
Development adds `'unsafe-eval'` (React debugging), inline styles and `ws:` for hot reload, nothing else (checked with `next dev`:
hydration, interaction, 0 violations).

Nonce: 16 bytes from `crypto.getRandomValues`, base64; refused by `buildCsp` if malformed (blocks directive injection); a new one
per request; never logged (server log searched), never in a cookie, URL or redirect (Next repeats it in the same response's
preload `Link` header, which is inherent). Static headers (`nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`,
`COOP`) are unchanged in `next.config.ts`. **HSTS is unchanged** (`includeSubDomains`, no `preload`); the subdomain decision (F11)
and all real-HTTPS verification remain for Day 42.

### Compatibility problems found and how each was fixed (the policy was not weakened for any)
1. **The 404 page was a static shell**, so its 15 scripts had no nonce and would never hydrate. The root layout now awaits
   `connection()`: every page, including not-found, renders per request.
2. **Motion's `AnimatePresence popLayout` injects an empty `<style>`** (add to cart, route changes): refused with "Applying inline style
   violates style-src". Found by the browser test, not by the route sweep. Fixed with `<MotionConfig nonce>` (`providers.tsx`),
   the nonce read server-side by `src/lib/security/nonce.ts`. No `unsafe-inline` for style elements was needed.
3. **API routes lost the CSP** when the matcher excluded `/api`. A pre-existing journey requires it, and it failed. The matcher now
   covers API routes (and always overwrites a client-supplied `x-aporia-path`).
4. **Test-harness artefacts, not policy faults:** code run through Playwright `evaluate` is trusted (and DevTools allows `eval`
   during the call), so injection is simulated by adding markup to the real server response, and the `eval` check runs in a
   nonce-bearing script added after `evaluate` returns.

## 4. Tests (new)
- `tests/unit/csp.spec.ts` (19): nonce shape, 20,000 draws all distinct, bit balance, malformed nonce rejected; production, development and
  upgrade policies; no wildcard, no `http:`, only one `'unsafe-inline'`; proxy propagates the same nonce to the request header, 200
  requests give 200 nonces, a forged client CSP or path header is overwritten, redirect and no-store behaviour of the gate, the matcher.
- `tests/e2e/csp.spec.ts` (14, run on desktop and mobile): header and unique nonce on 14 routes plus repeats; **every `<script>` in
  every page's HTML carries that response's nonce**; no violation or console error on any route, after hydration, add to cart, 404
  to client navigation, quick view, wishlist, search and a failed sign-in; and **enforcement**: reflected inline script (with and
  without a wrong nonce), inline event handler, `javascript:` URL, third-party script, frame, stylesheet, object and `fetch`, injected
  `<style>`, `eval` and `new Function` (even inside a nonce script), `<base>` and a cross-origin form post are all refused, while
  server-rendered style attributes still paint.
- `tests/unit/catalogue-map.spec.ts` (9) and `tests/db/catalogue-read.db.spec.ts` (1), section 2.
- `tests/build/build-without-db.spec.ts` updated: the 404 page is no longer pre-rendered; only `/_global-error` and the favicon are.

## 5. Results
| Command | Result |
|---|---|
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | clean |
| `pnpm test:unit` | **70 passed** |
| `pnpm test:build` | **6 passed** |
| `pnpm test:e2e` | **155 passed, 5 skipped** (viewport-conditional), 0 failed |
| `pnpm test:db` (Neon `dev`) | **66 passed, 1 skipped** |
| `pnpm test:journeys` | **62 passed, 63 skipped** (opt-in lab suites). A first run had **1 failure** (CSP missing on API responses, item 3); after the fix, the security journey and then the full suite were re-run |
| `pnpm test:soc` (local mock) | **6 passed** |

## 6. Remaining limitations
1. `/_global-error` (shown only if the root layout itself crashes) is pre-rendered and cannot hydrate under the nonce policy; its HTML displays.
2. `style-src-attr 'unsafe-inline'` remains (CSS-only risk). Removing it means moving inline style attributes to classes or CSSOM.
3. No CSP violation reporting (`report-to`/endpoint): a blocked resource in production is visible only in a visitor's console.
4. Measurements are laptop-to-Neon on 25 products; Vercel serverless cold starts (fresh instance, empty data cache, new database connection) are
   untested and likely dominate real cold latency. The 300 s display staleness of stock and price is unchanged and documented.
5. Real HTTPS, `upgrade-insecure-requests` in a browser on a real deployment, and `__Secure-` cookies remain unverified (Day 42).
6. The 8 to 52 KB RSC payload still carries the full catalogue on every page.
7. The Playwright Chromium here words violations as "Executing/Loading … violates"; the tests accept both wordings, but a future browser
   may differ.
8. Nothing is committed or on GitHub, so the CI jobs (`build-independence`, `secrets`, `dependencies`, and the e2e job now containing the CSP tests) still have not run.

## 7. Recommended Day 41
1. **Commit and push** Days 38 to 40 (one PR per batch of days, after your approval) so CI runs, and settle how to bring in `origin/main` `4690f9d`.
2. A **health endpoint** (database reachable, environment valid, no secrets) and a decision on CSP reporting, because both Day 39 (fail-closed per request) and
   Day 40 (browser-only violations) leave production problems visible only to users.
3. Vercel preview preparation as planned (project, environment variables from `DAY-39-REPORT.md` section 5, Neon preview branch policy), then
   **measure cold-start latency there** and decide whether the catalogue payload or the cache layer needs work.
4. Carry over the unfinished Day 39 plan topics: Neon branch lifetime and backups, pooling review, audit-log pruning.
