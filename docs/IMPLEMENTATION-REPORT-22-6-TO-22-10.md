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
