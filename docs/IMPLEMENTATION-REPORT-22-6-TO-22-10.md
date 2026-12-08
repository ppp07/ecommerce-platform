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
