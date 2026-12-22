# Day 43 report: deploy and verify the sign-in fix on the preview

Date: 2026-12-22. Local branch `feat/day-42-preview-preparation`; pushed to the existing GitHub `preview` branch as a fast-forward (`0e31e01..b125b41`).
No new branch, no merge to `main`, no history rewrite, no production deployment.

## 1. Commit
`b125b41 fix(auth): resolve post-login redirect loop`: exactly two files, `src/components/account/auth-forms.tsx` (LoginForm now calls
`window.location.assign(safeNext(next))` instead of `router.replace` + `router.refresh`; same-origin restriction unchanged) and
`tests/journeys/auth.spec.ts` (regression test). Everything else stayed uncommitted by instruction: Day 42/43 docs, `tests/preview/`,
`playwright.preview.config.ts`, the `test:preview` script in `package.json`.

## 2. Local verification (before the push)
`pnpm lint` clean, `pnpm typecheck` clean, `auth.spec` journeys **13 passed** including the new regression test. That test **failed before the fix**
(Day 42: stayed on `/login?next=%2Faccount`) and passes now; the old-behaviour failure was observed in this project's Day 42 run, not re-created today
(re-creating it would need stashing or reverting work, which was not allowed). The journeys create and delete their own rows on the Neon `dev` branch, as they always have.

## 3. Deployment
GitHub reported the Vercel status for `b125b41` as **success** ("Deployment has completed"). The immutable per-deployment URL of the new build was not
available (no Vercel login, and GitHub lists no deployment objects), so verification used the preview-branch alias
`https://aporia-git-preview-ppp07.vercel.app` (HTTP 200 on health; Deployment Protection still on, reached with the user-supplied automation bypass header, never printed, temp copy deleted).
That the alias serves the new build is inferred from behaviour: the old build failed `next=/account` and this one does not.
The previous URL (`aporia-nqnrg1ilz-ppp07`) is the old immutable deployment.

## 4. Preview results (`pnpm test:preview`, `docs/day-43-evidence/preview-runs-3x.txt`)
| Check | Result |
|---|---|
| Sign-in with `next=/account` | **Pass**: lands on `/account` |
| Sign-in with the default target | **Pass**: `/account` |
| Sign-in with `next=/account/orders` | **Pass** |
| No redirect loop | **Pass**: at most one navigation after landing over 4 s, `main` not empty |
| Reload and navigation keep the session | **Pass** (reload, then `/shop`, then `/account` heading visible) |
| Register, logout, protected-route redirect, login again, wrong-password message | Pass |
| Session cookie | `__Secure-`, Secure, HttpOnly, SameSite=Lax |
| Cart and wishlist persistence, checkout gated for an unverified account | Pass |
| Storefront pages, 404, nonce per request, real-browser CSP report (Success), 0 CSP violations on pages | Pass |
Full-suite runs on the fixed build: one run **passed 7 of 7**; an earlier run failed at the cart cleanup click of the cart test (timeout, not the sign-in
checks; it passed on rerun, so treat it as a possible intermittent slow-network flake, not diagnosed); one rerun's output was not captured.
**Test-design note:** the first attempt failed on the third consecutive sign-in with HTTP 429. That is the app's limiter (5 sign-ins per 60 s per address,
`src/lib/auth/server.ts`) working as designed; the test now waits for the window. Real users are unaffected unless they sign in more than five times a minute.

## 5. Conclusion
**The sign-in redirect bug is fixed on the deployed preview** (verified for three destinations, with reload and navigation).

## 6. Remaining and pending
- **Synthetic accounts left in the Neon `dev` branch.** The preview and local runs created accounts named `preview-smoke-*@example.com` (customers, no orders;
  Day 42 deleted 14, today's runs added roughly 8 more, exact count not checked). Cleanup was blocked by auto mode because Day 43 forbids touching the dev
  database; they are harmless but should be deleted by prefix when you allow it (guarded script pattern as in Day 42).
- Still unverified (unchanged from Day 42): test order and order confirmation, disabled account on the preview, cold starts, pool behaviour, Vercel settings
  (production branch, Preview-only variables), function region (`iad1`) versus edge (`bom1`).
- The bypass secret was shared in conversation: rotate or revoke it in Vercel.
- The uncommitted Day 42/43 test and docs files need a decision on whether and where to commit them.
- `main` does not contain the fix yet (no merge was permitted); merging the `preview` branch to `main` is a separate decision.

## 7. Boundaries
Production deployment, production database, Neon migrations/resets/seeds and Deployment Protection settings were untouched. The Neon `dev` branch received only
the application's own writes from the sign-up tests (and the journeys' self-cleaning rows). No secret was read or printed.

## Follow-up (same day): cleanup and full regression

### Synthetic account cleanup (explicitly authorised, Neon `dev` branch only, guard passed)
Each account had to satisfy every condition or be skipped: email matches `^preview-smoke-[a-z0-9]+@example.com$`, name `Preview Smoke`, role CUSTOMER, unverified, ACTIVE,
no orders, no addresses, created within the last 3 days. Deletion used one `deleteMany` per user id with an `orders: none` guard (no broad DELETE, no truncate, no migration or seed);
sessions, cart and wishlist rows went by the schema's cascade. Script kept as evidence: `docs/day-43-evidence/cleanup-script.mts.txt`.
| Pass | Found | Deleted | Skipped | Re-check by same prefix |
|---|---|---|---|---|
| Before the regression runs | 6 | 6 | 0 | 0 |
| After the three regression runs | 3 | 3 | 0 | 0 |
Total 9 found, 9 deleted, 0 skipped. All were created 2026-12-22 08:17 to 09:01 UTC, matching my runs. One of the first six held one wishlist row (left by the run that timed out). The three accounts from the
final runs held no cart or wishlist rows, so the test's own cleanup now works. Production branch: never accessed (the guard refuses anything but `dev`).

### Regression runs against the preview (commit `b125b41`, alias `aporia-git-preview-ppp07.vercel.app`)
Three full `pnpm test:preview` runs, 70 s apart (sign-in limit respected, not weakened): **3 of 3 passed, 7 of 7 tests each** (about 3.5 min each). Covered: registration; sign-in with `next=/account`, the default and `next=/account/orders`
(no loop); reload and navigation persistence; logout and login again; wrong password; protected-route redirects (account, checkout); cart persistence and removal; wishlist add and removal; checkout verification gate;
per-request nonce; 0 CSP violations on pages; real Chromium CSP report delivered (Success). Full output: `docs/day-43-evidence/preview-runs-3x.txt`.

### The earlier cart-test timeout
**Not reproduced in 3 runs plus 1 earlier passing run; root cause not proven.** The old step was a bare `click()` with the default 120 s test timeout, so the log did not say which click. Evidence points at the wishlist removal:
the account from the failed run kept one wishlist row but no cart item, so the cart removal had succeeded and the wishlist removal did not. Likely cause: the remove button only exists after the signed-in data has synced, and the test clicked without waiting for that
(a test defect, not an application failure). The test was changed, not skipped: each removal now waits for `html[data-account-ready]`, asserts the button is visible, waits for hydration, clicks, then asserts the item is gone, each with a 20 s bound and a message naming the step.
Failure traces and screenshots are retained (`trace: retain-on-failure`). If it recurs, the trace will show the page state. Classification of everything seen: the 429 was the app's rate limit (test pacing), the cart timeout a test-design/cleanup issue, the sign-in loop a real application bug (fixed); no infrastructure failure occurred.

### Still pending or unverified
Test order and order confirmation (needs email verification and a data-safe branch), disabled account on the preview, cold starts, pool behaviour, Vercel settings checks, rotating the bypass secret (the existing secret was reused from the conversation and its temp copy deleted; no new secret was created),
committing the Day 42/43 docs and preview test files, and merging `preview` into `main` (not done, not authorised). No code outside the test files changed; nothing was committed or pushed in this follow-up.
