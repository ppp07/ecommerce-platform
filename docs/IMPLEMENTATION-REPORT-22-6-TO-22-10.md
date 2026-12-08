# Implementation report: Days 22.6 to 22.10

Running log. Each stage is appended as it completes.

## Decisions

- Better Auth with the Prisma adapter; database-backed rate limiting; Resend abstraction with a file outbox fallback.
- Static storefront pages stay static: the header is not session-dependent; Account links to `/account`, which redirects when signed out.
- Test accounts use `@aporia-test.example` with the worker pid in the address; cleanup is scoped so parallel workers never delete each other's users.
- All migrations and writes go to the Neon **dev** branch through the guard.

## Stage 22.6: Customer authentication: complete

- Schema + migration `20261208100000_auth` (users, sessions, accounts, verifications, rate_limits; case-insensitive unique email; role CHECK).
- Registration, login, logout, verification, password reset, protected account area, admin login shell, privacy page.
- 12 journey tests in `tests/journeys/auth.spec.ts` (success, failures, rate limits, mass assignment, open redirect, session revocation, unauthorized access); overhaul demo-only tests removed because the demo screens no longer exist.
- Fallbacks: dev email outbox when no Resend credentials.
- Open item for the user: Resend API key and verified sender domain for production.

## Stage 22.7: Admin dashboard and catalogue management: complete

- Migration `20261208110000_admin` (applied to the Neon dev branch): `ProductStatus` enum + `products.status`, `inventory_movements`, `audit_logs`.
- Admin pages now read the database: overview (live stats, low stock, audit feed), products (filters, search, create/edit, publish/unpublish/archive), categories, customers (admin only). Orders pages are guarded but still show sample data until 22.9.
- Server Actions (`src/modules/admin/actions.ts`): permission check, zod validation, change + audit in one transaction, storefront cache refresh.
- Inventory: compare-and-set and atomic adjust; ledger of movements.
- `pnpm admin:bootstrap` / `pnpm admin:promote` (guarded, refuses second bootstrap, never demotes the last admin).
- Storefront shows PUBLISHED products only; product/collection pages render on demand for new slugs.
- Fix found by the tests: `formatINR` rounded prices with paise (₹4,999.50 showed ₹5,000); it now shows paise when present.
- Tests (`tests/journeys/admin-catalogue.spec.ts`, 9 tests): customer/anonymous/staff access, create → publish → storefront → unpublish → archive → restore, 12 invalid-input cases, duplicate SKU/slug, stale-edit conflict, 12-way concurrent stock removal (stock ends exactly 0, 5 movements), and forged Server Action replays from customer/anonymous/staff (with admin and staff positive controls).
- Decisions: no hard delete (archive instead); image uploads are a documented limitation (paths only); STAFF can manage inventory and orders but not products.
- Test infra: stateful journeys run as `pnpm test:journeys`, separate from `pnpm test:e2e`, because they temporarily add products that storefront baseline tests would otherwise see; the e2e server clears the persisted data cache on start.
- Open item for the user: create the real first admin with `pnpm admin:bootstrap` (not done here, to avoid creating a credential on the shared dev branch).

## Stage 22.8: Persistent shopping and accounts: complete

- Migration `20261208120000_shopping` (applied to the Neon dev branch): carts, cart_items, wishlist_items, addresses with CHECKs and a partial unique index for the default address. (The first attempt generated an empty diff because of a duplicated relation in my schema edit and failed harmlessly before changing anything; I marked that migration rolled back with `prisma migrate resolve` on the dev branch and re-applied the corrected SQL.)
- Server cart and wishlist (`src/modules/cart/server.ts`, `src/modules/wishlist/server.ts`, actions), hybrid `useCart`/`useWishlist` (guest = localStorage, signed in = server with optimistic updates), `StoreSync` for merge-on-sign-in, sign-out and focus refresh. Storefront pages stay static.
- Profile editing and a validated address book under `/account` and `/account/addresses`.
- Bugs found by the new tests and fixed: (1) first-time cart creation raced on the unique `userId` (Prisma `upsert`), now a single `INSERT … ON CONFLICT DO NOTHING`; (2) bursts of concurrent mutations failed with `P2028` under a 5-connection pool and 2 s transaction wait, now a configurable pool (default 10) and a 15 s wait.
- Tests (`tests/journeys/shopping.spec.ts`, 8 tests): guest merge incl. reload, logout and a second device; quantity-sum merge with cap; server-side stock cap, draft/nonexistent products and invalid quantities rejected; 20-way concurrent add; cross-customer cart isolation; profile persistence and consent timestamps; address validation (7 invalid cases), default handling, edit, delete; IDOR replay against another customer's address.
- Decisions: cart works for unverified accounts (verification is enforced at checkout); the existing toast wording stays until checkout lands in 22.9.

## Stage 22.9: Orders and checkout: complete

- Migration `20261208130000_orders` (applied to the Neon dev branch): `orders`, `order_items`, `order_events`, `OrderStatus` enum; CHECKs make it impossible to store a paid status or inconsistent totals.
- `/checkout` (verified customers only), confirmation page, order history and detail, customer cancel for pending orders; admin order list (status filter, search), detail, lifecycle controls with confirmation for cancellation; dashboard shows real order metrics. Demo order and customer modules were deleted.
- Transactional `placeOrder` with server-side price verification, atomic conditional stock decrement, idempotency key, cart lock, ledger entries and cart clearing. Cancellation restocks.
- Copy: "added to your preview cart / checkout arrives later" replaced with real wording, and the two e2e assertions on that toast were updated to the new text.
- Tests (`tests/journeys/checkout.spec.ts`, 10 tests): complete order through the UI (persistence, snapshot immutability, cart emptied, stock and ledger), anonymous/unverified blocked (incl. forged request), tampered and stale totals, insufficient stock / draft product / empty cart / foreign address with no partial change, 3 concurrent buyers for 2 units (exactly 2 orders), 6-way double submit (exactly 1 order), cross-customer order privacy and cancel replay, admin lifecycle + restock + audit, illegal and racing transitions, staff vs customer vs anonymous authority, database CHECKs refusing "PAID" and inconsistent totals.
- Test infrastructure: a Playwright `globalTeardown` removes all test users, orders (restocking first) and temporary products after every run; the dev DB was verified clean afterwards (0 test users, 0 orders, stock back to seed values).
- Decisions: stock is deducted at order time and returned on cancel (no separate reservation, since there is no payment step); customers can cancel only pending orders.

## Stage 22.10: Hardening, full journeys, security tests, CI: complete

- **Security headers** (`next.config.ts`): nosniff, frame denial, referrer policy, permissions policy, COOP, no `X-Powered-By`; in production builds also a CSP and HSTS. `'unsafe-inline'` for scripts is a documented limitation (`docs/SECURITY.md`).
- **Full journeys** (`tests/journeys/full-journeys.spec.ts`): customer (register, verify, sign out, sign in, browse, wishlist, cart, address, checkout, order history, sign out, protected pages closed) and admin (login, dashboard, create and publish a product, add stock, a customer buys it, the admin ships it).
- **Security and abuse tests** (`tests/journeys/security.spec.ts`, 8 tests): headers, CSP violations measured in a real browser on 19 pages, XSS payloads, SQL-injection strings, oversized and malformed input, rate limits, cross-origin (CSRF) requests to the auth API and to a replayed Server Action, anonymous access, no secret files served.
- **CI** (`.github/workflows/ci.yml`): `postgres:17` service container, migrate and seed, a per-run random auth secret, least-privilege permissions, and all three suites sequentially. No Neon credential is ever present. `scripts/db/guard.ts` accepts a database only if it is an allow-listed Neon branch, or every URL is on localhost with no Neon branch declared (unit-tested, including hostile hostnames). The whole pipeline was rehearsed locally in a clean copy of the repo (no `.env.local`, throwaway Postgres container): migrate, seed, 18 DB, 127 storefront and 49 journey tests passed.
- **Docs**: `SECURITY.md` (new), `DATABASE.md` (migrations, pool size, CI), `SHOPPING.md` (hard-reload edge), `DEPLOYMENT.md`, README, `.env.example`.

### Defects found by the new tests and fixed

| Found by | Defect | Fix |
|---|---|---|
| CSP test | Account pages raised a CSP `eval` violation: a client component imported a constant from a module that pulled the whole zod library into the browser bundle (zod probes `new Function`). | `INDIAN_STATES` moved to `src/modules/accounts/states.ts`; the client no longer ships zod. |
| Header test | The proxy's redirect for signed-out visitors had no `Cache-Control`. | Redirects are now `private, no-store`. |
| CSRF test | Sign-out from a foreign origin was only refused for a live session (an anonymous call is a harmless no-op); the test now uses a real session as the victim and checks it survives. | Test corrected; behaviour was already safe. |
| Repeated runs | Checkout could lag the cart by one click. | `CheckoutLink` waits for the write queue (earlier in this stage). |
| Repeated runs | Guest clicks made while a sign-in merge was in flight could be lost. | Lossless single-flight sync loop in `StoreSync`. |

### Flakiness work (honest account)

Repeated full runs under four workers showed timing-dependent failures in the tests, not in the product's data integrity:
1. A hard page reload right after an optimistic cart click discards the in-flight write. This is a real but narrow edge (documented in `SHOPPING.md`); the tests now wait until the database holds the row, as a user watching it save would.
2. A click made before the signed-in cart has loaded goes through the guest merge path (lossless, verified), whereas tests that capture the account's own request need the account path. `StoreSync` now sets `data-account-ready` on `<html>` and the tests wait for it.
3. The journeys project waits up to 15 s per assertion (real remote database, four workers) instead of 5 s. No assertion was removed or loosened.
4. A product-count assertion compared totals while other workers created products; it now counts only the real catalogue.

After these changes: 6 consecutive full journey runs passed (49/49), the storefront suite (127 passed, 5 skipped) and DB suite (18) passed.

### Final results

| Check | Result |
|---|---|
| `pnpm lint`, `pnpm typecheck`, production build | clean |
| `pnpm test:e2e` (desktop and mobile) | 127 passed, 5 skipped (database-source tests that need `test:e2e:db`) |
| `pnpm test:db` | 18 passed |
| `pnpm test:journeys` | 49 passed |
| `pnpm audit --prod` | no known vulnerabilities |
| CI rehearsal on a throwaway local Postgres | all suites passed |

I did not run an ad-hoc script to count leftover rows in the Neon dev branch (it would have had to load `.env.local` outside the test helpers). Cleanup relies on the suites' own teardown, which removes test data and restores stock before deleting.

### Open items for the owner

1. **Neon `dev` branch expires on 2026-12-15** (7-day TTL in `neon.ts`). Extend or exempt it, or rebuild with `neon checkout dev --create`, `pnpm db:migrate`, `pnpm db:seed`.
2. **Production email** needs `RESEND_API_KEY` and a verified sender domain for `EMAIL_FROM`. Until then email goes to the dev outbox only.
3. **First admin**: run `pnpm admin:bootstrap` against the intended branch. Not done here.
4. Real payments are out of scope: the checkout is a test and a CHECK constraint enforces it.
5. Production `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` (https) must be set per environment.
6. Nothing has been pushed or merged.

## Addendum: email verification fix

**What was wrong**
1. In development a verification email was only written to `.data/outbox/*.json`. There was no way to read it, yet the UI said "We sent a verification link to <address>", so a real address never received anything and the flow looked broken.
2. Better Auth's verification link is a stateless signed token: not stored in the database, not single-use (reuse silently succeeded), and it signed in whoever held the link. Link scanners that fetch URLs could also trigger it.
3. Honest feedback was missing when no email provider is configured (production silently skipped sending).

**What changed**: hashed, stored, single-use 24 h tokens (`src/lib/auth/email-verification.ts`); a confirmation page with a button (`/confirm-email`); Better Auth's own verify endpoint closed; a clearly labelled development inbox (`/dev/outbox`, 404 in production); honest messages on `/verify-email`; `emailMode()` in `src/lib/email`. Details and production setup: `docs/EMAIL.md`.

**Tests added**: 8 journeys (`email-verification.spec.ts`: full flow, invalid/tampered tokens, expiry, reuse and 8-way race, resend replaces link, link verifies only its own account, inbox absent in production, unverified checkout) and 5 unit tests (`tests/db/email.spec.ts`: mode matrix, Resend request shape against a stubbed `fetch`, provider rejection leaks nothing, no token in logs). Full suites: 127 storefront, 23 DB, 57 journeys pass.

**Not verified**: real inbox delivery. It needs a Resend API key and a verified sender domain, which do not exist yet.
