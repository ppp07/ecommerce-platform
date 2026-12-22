# Day 42 report: preview verification

Date: 2026-12-22. Preview: `https://aporia-nqnrg1ilz-ppp07.vercel.app/`. Branch `feat/day-42-preview-preparation` (uncommitted, unpushed).
Access: Vercel Deployment Protection stayed **on**; the preview was reached with a Protection Bypass for Automation secret supplied by the user in
the shell (header only, never printed or stored in the repo; revoke it in Vercel when finished). No application setting, production variable,
database schema or catalogue record was changed. Evidence: `docs/day-42-evidence/` (`preview-latency.json`, screenshot). Tests: `tests/preview/smoke.spec.ts`,
`playwright.preview.config.ts`, `pnpm test:preview` (needs `PREVIEW_URL` and `VERCEL_AUTOMATION_BYPASS_SECRET` in the shell).

## 1. Deployment details (observed)
HTTPS only (HTTP gets 308 to HTTPS). Edge region `bom1`, **function region `iad1`** (x-vercel-id), HTTP/2. Preview shares the Neon `dev` branch with local development.
Not inspectable (Vercel CLI not logged in; no project-settings access): production branch, variable scoping, deployment list. See section 8.

## 2. Health
| Endpoint | Result |
|---|---|
| `/api/health/live` | 200 `{"status":"ok"}`, `no-store` |
| `/api/health/ready` | 200 `{"status":"ready","checks":{"environment":"ok","database":"ok"}}`, `no-store` (database reachable from Vercel) |
Latency: section 6. No credentials or internals in either body.

## 3. Authentication (synthetic accounts, real browser, HTTPS)
| Check | Result |
|---|---|
| Register | Pass (account created, redirected to verify-email) |
| Session cookie | `__Secure-` prefix, Secure, HttpOnly, SameSite=Lax, path `/`, not readable from `document.cookie` |
| Session persistence (reload) | Pass |
| Logout, then protected route | Pass (redirect to `/login?next=...`) |
| Login again (to `/account/orders`), wrong password message | Pass |
| **Login with `next=/account`** | **FAIL on the deployed build** (see below) |
| Disabled-account restriction | **Not tested** here: it needs an admin or database write on the shared dev branch. Covered by the local journey `account-disable.spec.ts` |
| Email verification | Not possible: the preview has no email service (by design, no Resend). Not bypassed |

**Bug found and fixed in the repository (not yet deployed).** After a successful sign-in with `next=/account` (also the default target), the visitor stayed
on `/login` in a client refresh loop (thousands of navigations). Cause: the signed-out header prefetches `/account`, whose answer is a redirect to `/login`;
the client router cache reused it after sign-in. It reproduced on a **local production build too**, so it is an application bug, not a Vercel issue, and was not
caught earlier because the journeys signed in with other `next` targets. Fix: `LoginForm` now navigates with `window.location.assign(safeNext(next))` (a full page
load; the target is still restricted to same-origin paths). New regression test in `tests/journeys/auth.spec.ts` (failed before the fix, passes after; 13 auth journeys pass).
The preview still runs the old build, so the smoke test records the old behaviour as an observation. **It needs a commit, push and a new preview deployment, which were not authorised.**

## 4. Storefront and checkout
| Check | Result |
|---|---|
| Home, shop, collection, product detail, search | 200, `h1` visible, hydrated, nonce on scripts, 0 CSP console violations |
| Unknown path | 404 |
| Cart add and persistence for a signed-in account (reload after save) | Pass |
| Wishlist add (count updates) | Pass; removed with the cart item afterwards |
| Checkout | **Gated as designed**: an unverified account sees a verification prompt and no "Place test order" button |
| Test order and confirmation | **Not verified.** Placing an order needs a verified email (no email service on the preview) and would reduce stock on the shared dev branch, which was out of bounds |
Cleanup: 14 synthetic users (`preview-smoke-*@example.com`, from the preview and local reproduction runs; no orders) were deleted by exact prefix, dev branch only (guard passed). Cart and wishlist rows went with them.

## 5. HTTPS and CSP
- Nonce differs on every request (3 of 3 distinct); policy as designed (`script-src 'self' 'nonce-…' 'strict-dynamic'`, `style-src` nonce, `frame-ancestors 'none'`, `upgrade-insecure-requests`, `report-uri` and `report-to`), `Reporting-Endpoints` present, HSTS `max-age=63072000; includeSubDomains`, nosniff, frame DENY, referrer and permissions policies present.
- No CSP violations on any storefront or account page, so Motion and hydration work under the policy on the deployed site.
- **Real browser report delivery verified** (Chromium "new headless", Chrome DevTools Reporting API events): `csp-violation` report added, pending, then **Success** (the endpoint accepted it). Earlier doubt from the headless shell is resolved: it was that shell, not the policy.
- Endpoint on the preview: valid 204, malformed 400, wrong type 415, GET 405, 20 KB body 413, over-limit 429 with `Retry-After: 60`. The 429 came after about 35 posts, not 20, because the limiter is per instance in memory (documented). Redaction is covered by unit tests; log lines were not read (no Vercel log access).

## 6. Performance (time to first byte, 20 samples, one laptop in India; `preview-latency.json`)
| Path | p50 | p95 |
|---|---|---|
| `/api/health/live` | 490 ms | 552 ms |
| `/api/health/ready` | 512 ms | **2147 ms** (max 3714) |
| `/` | 539 ms | 579 ms |
| `/shop` | 539 ms | 609 ms |
| Product, collection, search | 517 to 519 ms | 569 to 639 ms |
TCP+TLS setup is only 27 to 44 ms, yet even the do-nothing liveness route takes about 450 ms server-side. The edge is `bom1` and the function `iad1`, so this floor is most likely the cross-region hop (hypothesis, not proven). Warm pages cost about the same as the empty health route, so the page work itself is small.
**Cold starts:** not measured properly (one cannot force one). The first request after idle took 1.2 s (live) and 2.6 s (ready): single samples, probable cold start plus database wake, not proof. The ready p95 outliers are cache-expiry database pings (5 s cache), likely Neon wake or a new connection.

## 7. Database observations
Readiness proves Vercel reaches the Neon `dev` branch. Pool utilisation, connection counts and Neon scale-to-zero behaviour were **not measured** (no Neon or Vercel log access). Region of the Neon branch is unknown to me; match the Vercel function region to it.

## 8. Security findings
1. Deployment Protection works (all anonymous requests redirected to SSO) and was not changed.
2. Cookie, header and nonce behaviour on real HTTPS match the design.
3. The sign-in loop (section 3), a functional bug, fixed locally.
4. Not verifiable: production branch is `main`; Preview-only variables; no unexpected production deployment; protection mode details. All need Vercel project access.
5. The shared `dev` branch means previews write into development data; synthetic rows are cleaned, but a separate preview branch remains the better design (Neon Free plan keeps this a choice).

## 9. Failures and blockers
Sign-in bug awaiting deployment; test order/confirmation and email verification untestable without an email service and a data-safe branch; disabled-account and Vercel-settings checks not done; cold start unmeasured; function region mismatch suspected.

## 10. Is Day 42 genuinely complete?
**No, mostly complete.** Verified on the deployed preview: health, HTTPS cookies and headers, CSP and real report delivery, register/login/logout/session, cart and wishlist, read pages. Not complete: checkout and order confirmation, disabled-account on preview, cold starts and pool behaviour, Vercel settings checks, and the sign-in fix is undeployed.

## 11. Recommended Day 43
1. With authorisation: commit the fix, push, and let the preview redeploy; rerun `pnpm test:preview` (should show the `next=/account` observation as `/account`).
2. Decide the preview email path (Resend test sender or a dev-only verification route is NOT acceptable; use a real test mailbox) so checkout and order confirmation can be verified, ideally on a separate Neon preview branch with disposable stock.
3. Set the Vercel function region to the Neon region and re-measure; measure cold starts after 15+ minutes idle.
4. Rollback plan and retention decision from the Day 41 report; revoke the automation bypass secret afterwards.

## Update (Day 43): sign-in fix deployed and verified
Commit `b125b41` ("fix(auth): resolve post-login redirect loop") was pushed to the `preview` branch; Vercel reported success. On the deployed preview (alias
`aporia-git-preview-ppp07.vercel.app`) sign-in with `next=/account`, the default target and `next=/account/orders` all land correctly with no loop and the session survives
reload and navigation. Details and the remaining items in `DAY-43-REPORT.md`. Sections 3 and 9 above describe the state before the fix.

## Update (Day 43 follow-up)
Synthetic account cleanup completed on the Neon dev branch (9 found, 9 deleted, 0 skipped across two passes; none left). Three more full preview regression runs on the fixed build passed 7 of 7 each.
The earlier cart-test timeout was not reproduced; the test was hardened (see `DAY-43-REPORT.md`). Evidence: `docs/day-43-evidence/`.
