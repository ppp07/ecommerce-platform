# Database (Neon PostgreSQL + Prisma)

Scope: the **catalogue** only (categories, products, images, specifications, inventory). Nothing else is persisted yet: no auth, no orders or checkout, no payments, no SOC-Lite. Cart and wishlist are still browser `localStorage`.

## Stack

| | |
|---|---|
| Database | Neon PostgreSQL (project `still-sky-00075057`) |
| ORM | Prisma 7.10 (`prisma-client` generator, CJS output in `src/generated/prisma`, git-ignored, rebuilt on install/build) |
| Driver | `@prisma/adapter-pg` over the **pooled** `DATABASE_URL`; migrations use the **direct** `DATABASE_URL_UNPOOLED` |
| Validation | `zod` (`src/modules/catalog/schema.ts`) before any seed write |

Prisma 8 is only a release candidate, so the stable 7.10 line is pinned.

## Migrations in order

| Migration | Adds |
|---|---|
| `20261208000000_init` | categories, products, images, specs, inventory |
| `20261208100000_auth` | users, sessions, accounts, verifications, rate_limits (case-insensitive unique email, role CHECK) |
| `20261208110000_admin` | `ProductStatus` + `products.status`, `inventory_movements`, `audit_logs` |
| `20261208120000_shopping` | carts, cart_items, wishlist_items, addresses (quantity 1-10, pincode and phone CHECKs, one default address per user) |
| `20261208130000_orders` | orders, order_items, order_events, `OrderStatus` (TEST payment mode and total arithmetic enforced by CHECKs) |
| `20261208140000_security_outbox` | `security_event_outbox` (durable queue for SOC-Lite events) |
| `20261219000000_user_status` | `users.status` (`ACTIVE`/`DISABLED`), `disabledAt`, `disabledReason`, two CHECK constraints and an index. Additive: every existing account becomes `ACTIVE`, nothing is rewritten (Day 38) |

## Schema (`prisma/schema.prisma`)

The tables above are described in `AUTH.md`, `ADMIN.md`, `SHOPPING.md` and `ORDERS.md`. The catalogue core:

`categories` 1—n `products` 1—n `product_images`, 1—n `product_specs`, 1—1 `inventory_items`.

- **Money is integer paise** (`pricePaise`, `compareAtPaise`). No float or Decimal anywhere.
- Product ids keep the existing public form (`prod_001`), because browser carts and wishlists reference them.
- `listedAt` (business date, drives the "New" badge) is separate from `createdAt`/`updatedAt` (row bookkeeping).
- Indexes: unique `slug`, `sku`, `(productId, position)` on images and specs; indexes on `categoryId`, `listedAt`, `bestseller`, and each child `productId`.
- Foreign keys: child rows cascade with their product; a category with products cannot be deleted (`Restrict`).
- `CHECK` constraints (in `prisma/migrations/20261208000000_init/migration.sql`, because Prisma cannot express them): price > 0, compare-at > price, 1–3 highlights, slug format, image paths start with `/` (no hotlinks), quantity >= 0, `0 <= reserved <= quantity`.
- Available stock is `quantity - reserved`. Orders decrement `quantity` atomically at placement and restore it on cancellation, each with an `inventory_movements` row.
- Images: every product has two `RENDER` rows (`/products/<slug>-a.png`, `-b.png`). A future photo is a `PHOTO` row and renders with `object-cover`.

## How the app reads data

`src/modules/catalog/repository.ts` (server-only) loads the whole catalogue (25 products) in one query, cached with `unstable_cache` (tag `catalogue`, 5 minutes). `queries.ts` derives everything from it in memory. Client components (cart, wishlist, recommendations) read it from `<CatalogueProvider>` in the store layout. Pure helpers (badges, sorting) live in `helpers.ts`.

- **The build never reads the catalogue** (Day 39, F1). `loadCatalogue()` calls `connection()`, so every route that shows the catalogue renders per request; nothing is pre-rendered from a database or from the seed, whether or not `DATABASE_URL` is set at build time. `pnpm build` needs no reachable, migrated or seeded database (`pnpm test:build` proves it).
- `DATABASE_URL` set: reads Postgres at request time. If it is unreachable the request **fails loudly** (HTTP 5xx); there is no silent fallback.
- `DATABASE_URL` unset, development or local tests only: serves the seed data in `src/modules/catalog/products.ts`, which is also what the database is seeded from. A **production** server without `DATABASE_URL` refuses (src/lib/env), so seed data can never mask a misconfigured deployment. `GET /api/health/catalogue` reports `{ source: "database" | "static", products, categories }` and no connection details.
- Refresh after a data change: `revalidateTag("catalogue")`, or wait for the 5-minute window.

## Local setup

```bash
pnpm install                                   # runs `prisma generate`
neon login                                     # once
neon checkout dev --create                     # writes DATABASE_URL etc. into .env.local (git-ignored)
pnpm db:migrate                                # prisma migrate deploy (pending migrations only)
pnpm db:seed                                   # idempotent upserts
pnpm dev
```

`.env.local` and `.neon` are git-ignored. Never commit or paste connection strings.

## Safety rails

- `scripts/db/guard.ts` refuses any database command unless `NEON_BRANCH` is allow-listed (default: `dev`; override with `DB_ALLOWED_BRANCHES=dev,preview-x`). `production`, `main` and unknown branches are always refused. A throwaway Postgres on this machine (CI service container) is also accepted, but only when `NEON_BRANCH` is entirely unset and every configured URL points at `localhost`/`127.0.0.1`; a Neon host can never pass. It is enforced in `prisma.config.ts` (so even a raw `prisma migrate ...` is guarded), in the seed script and in the DB tests.
- Migrations use `migrate deploy` only. Do not use `migrate dev` or `migrate reset` here.
- The seed only upserts: it never deletes, truncates or resets. Catalogue content is synced to the seed source; **inventory rows are create-only**, so later stock changes are never overwritten.
- New migrations are authored without a database: `prisma migrate diff --from-schema <old> --to-schema prisma/schema.prisma --script`, reviewed, then committed.

## Commands

| Command | Purpose |
|---|---|
| `pnpm db:generate` | Regenerate the Prisma client |
| `pnpm db:status` | Migration status of the guarded branch |
| `pnpm db:migrate` | Apply pending migrations (guarded) |
| `pnpm db:seed` | Seed/sync the catalogue (guarded, idempotent) |
| `pnpm test:db` | Database tests: counts, parity with the pre-database baseline, constraints (all probes roll back) |
| `pnpm test:e2e:db` | Source tests that require the app to be database-backed (`EXPECT_CATALOGUE_SOURCE=database`) |
| `pnpm test:e2e` | Storefront tests (desktop and mobile) against a production build |
| `pnpm test:journeys` | Stateful journeys: auth, admin, cart, checkout, security (needs the database) |

## Branch strategy and expiry

`neon.ts` gives every non-default branch a 7-day TTL, so the `dev` branch created on 2026-12-08 **expires on 2026-12-15**. Recommended approach:

1. Treat `dev` as disposable and reproducible: schema = migrations in git, data = `pnpm db:seed`. If `dev` expires, `neon checkout dev --create`, `pnpm db:migrate`, `pnpm db:seed` rebuilds it in under a minute.
2. Before the expiry, either extend it (`neon branches set-expiration dev ...`) or exempt it in the branch policy in `neon.ts`, so it stops expiring while you build on it. This repository does not change it automatically.
3. Real data belongs on the default `production` branch, which never expires. Do not run migrations or seeds against it from a laptop. Apply migrations to production from the deploy pipeline with `prisma migrate deploy` over `DATABASE_URL_UNPOOLED`, and only after the same migration has run on a dev/preview branch.
4. For risky schema work use a short-lived child branch of `dev`, which is what the TTL is for. Take a Neon restore point (instant restore) before any production migration.

## Deployment (Vercel)

Set per environment: `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct). Production and Preview should point at **different Neon branches**. `pnpm build` runs `prisma generate` first. Run `prisma migrate deploy` as a release step, not at runtime. CI (`.github/workflows/ci.yml`) never receives Neon credentials (it uses a throwaway Postgres), and a separate job builds with no database at all; run `pnpm test:db` locally or in a job that has a dev-branch connection.

## Pool size

`DATABASE_POOL_MAX` (default 10) sets the app's connection pool. The e2e web server uses 20 because the journey tests fire bursts of concurrent requests. Keep it below the Neon pooler limit for the plan.

## Continuous integration

CI never sees Neon credentials. It starts a `postgres:17` service container, applies migrations and the seed to it, and runs all three suites against it (see `.github/workflows/ci.yml`). The guard accepts that database because it is on localhost with no Neon branch declared.

## Known limitations

- Driver warning: `pg` prints a notice that `sslmode=require` is currently treated as `verify-full`. It is informational and behaves securely; pin `sslmode=verify-full` in the connection string when convenient.
- The seed re-syncs seeded products to the seed source, so it overwrites admin edits to them (inventory is create-only). Do not seed a database holding real catalogue changes.
