# Day 22.5: Application readiness audit

Date: 2026-12-08. Scope: read-only audit before Day 23 (customer authentication). Nothing in the application, the database or Neon was changed, and nothing was committed. This file is the only thing written.

**Method and safety.** Database facts come from SELECT-only queries (counts, `information_schema`, `pg_constraint`, `pg_indexes`, `_prisma_migrations`) run through the app's own Prisma client from a throwaway script outside the repository, after the branch guard (`scripts/db/guard.ts`) passed. No migration, seed, reset or write was run. `.env.local`, `.neon` and credentials were never opened or printed. The production Neon branch was never contacted (the guard refuses it). Application facts come from reading the source and grepping for server actions, route handlers, middleware/proxy, cookies, auth libraries and storage.

---

## 1. Database verification

**Target.** The guard resolved the pulled environment to Neon branch `dev`; `neon branches list` marks `dev` (`br-steep-dust-bixdx7nn`) as `[current]`. Database `neondb`, schema `public`.

### Exact counts (Neon `dev`)

| Table | Rows | Expected |
|---|---|---|
| `categories` | 5 | 5 |
| `products` | 25 | 25 (5 per category) |
| `product_images` | 50 | 50 (2 per product) |
| `product_specs` | 125 | 125 |
| `inventory_items` | 25 | 25 |

Tables present: `_prisma_migrations`, `categories`, `inventory_items`, `product_images`, `product_specs`, `products` (matches what you saw in the console).

### Migration state

One migration, `20261208000000_init`: finished, not rolled back, 1 applied step. `prisma migrate status` reported "Database schema is up to date" at the end of Day 22.

### Seed consistency (all checks pass)

- Every product has inventory (0 missing), exactly 2 images (0 exceptions) and at least one spec (0 missing).
- 25 distinct slugs and 25 distinct SKUs; per-category product counts 5/5/5/5/5.
- No non-positive price, no `compareAtPaise <= pricePaise`, no `reserved > quantity` or negative quantity.
- All 50 images are `RENDER` kind with `/products/...` paths (no hotlinks); `isDemo = false` on 0 products (every record is still labelled demo).
- Parity with the pre-database baseline fixture: ids, names, prices and stock all identical. Sum of prices 26,147,500 paise (₹2,61,475); 421 units in stock.

### Schema objects confirmed

- 10 CHECK constraints (price > 0, compare-at > price, 1-3 highlights, slug format, image position and public path, spec position, quantity >= 0, reserved range, threshold >= 0).
- 17 indexes including unique slug, SKU, `(productId, position)` on images and specs, and `categoryId`, `listedAt`, `bestseller` indexes.

**Conclusion:** the application targets Neon `dev`; the migration is applied; the seed is complete and consistent. Production was not touched.

---

## 2. Application functionality audit

Legend: **Real** = implemented and working end to end. **Partial** = works but without a server/database counterpart. **Demo** = UI only, simulates the behaviour. **None** = does not exist.

| Feature | Frontend | Backend | Database | Authorization | Verdict |
|---|---|---|---|---|---|
| Product catalogue and product detail pages | Real | Real (server-only repository, async queries, health endpoint) | Real (read path: Neon, cached 5 min) | n/a (public) | **Real, read-only** |
| Registration and login | Demo | None | None | None | **Demo-only** |
| Logout and session persistence | None | None | None | None | **Does not exist** |
| Customer profile | Demo | None | None | None | **Demo-only** |
| Cart persistence | Real UI | None | None | None | **Partial (device-local)** |
| Wishlist persistence | Real UI | None | None | None | **Partial (device-local)** |
| Order creation and history | Demo | None | None | None | **Demo-only** |
| Admin login and authorization | Demo shell | None | None | **None** | **Does not exist, `/admin` is open** |
| Admin product create, edit, delete | Demo | None | Read only | None | **Demo-only** |
| Inventory management | Read-only display | None | Data exists, no write path | None | **Partial (read-only)** |

### Evidence and detail

**Catalogue and PDP: real.** `src/modules/catalog/repository.ts` reads Postgres through Prisma, cached with `unstable_cache` (tag `catalogue`, 5 minutes); `queries.ts` derives everything in memory; client modules read a `CatalogueProvider` filled by the store layout. With `DATABASE_URL` unset it serves the seed data (CI). There is no write path (nothing calls `revalidateTag`, because nothing writes). Stock shown is `quantity - reserved`.

**Registration and login: demo.** `src/components/account/auth-forms.tsx` calls `e.preventDefault()` and sets a flag that shows "Demo only: no account was created". There are no server actions (`"use server"` appears nowhere), no route handlers except `/api/health/catalogue`, no `proxy.ts`/`middleware.ts`, no auth library, no `cookies()`/`headers()` usage, no password handling, no user table. The `minLength` 8 on the register password is browser-only. Forgot-password is the same pattern.

**Logout and sessions: none.** No sign-out control exists anywhere in `src`; no session or cookie is ever created, so there is nothing to persist. `src/modules/accounts/types.ts` documents the intended requirements (httpOnly cookies, rotation, revocation, emailed single-use reset tokens, server-enforced roles) but is not wired to anything.

**Customer profile: demo.** `/account`, `/account/orders` and `/account/orders/[id]` render a hardcoded `DEMO_ACCOUNT` and sample orders from `demo-customers.ts` and `demo-orders.ts`. These routes are **reachable by anyone with no sign-in** and show the same sample customer to every visitor. A banner states this.

**Cart: partial.** `src/modules/cart/store.ts` persists to `localStorage` (`aporia:demo:cart:v1`) through `createLocalStore`. It works within one browser. It is not tied to a user, not shared across devices, not server-validated, and the line price is taken from the catalogue at render time (no snapshot). Quantity clamping uses catalogue stock from the database via the provider, but only in the browser. The Checkout button is `disabled`.

**Wishlist: partial.** Same mechanism, key `aporia:demo:wishlist:v1`. The store's own comments say it must be replaced by authenticated, database-backed repositories.

**Orders: demo.** Order types exist (`src/modules/orders/types.ts`, with line-item snapshots designed in), but there is no `orders` table, no checkout flow (`src/modules/checkout/` is empty), and every order shown, in the account area and in `/admin/orders`, is fixed sample data pinned to the seed snapshot.

**Admin: open and demo.** `src/app/admin/layout.tsx` states in its own comment that the routes have no authentication or authorization and must be protected server-side before any deployment. There is no `proxy.ts`/`middleware.ts`, no session check and no role. The only protection is `robots: noindex` and a banner. `/admin/customers` and `/admin/orders` list fake data.

**Admin product CRUD: demo.** `product-form.tsx` validates locally and then shows "Demo only: nothing was saved". `delete-product-button.tsx` opens a confirmation dialog whose confirm button only sets local state. Edit pages do read the real product from the database, but no mutation reaches it. There is no audit log.

**Inventory: partial.** `inventory_items` (quantity, reserved, low-stock threshold) is real and feeds the admin stock column and the low-stock filter. There is no adjustment endpoint or UI, no reservation logic (`reserved` is a foundation nobody writes), no movement ledger, and no server-side oversell protection (which only becomes necessary once orders exist).

### Findings worth acting on

1. **`/admin/*` and `/account/*` are publicly reachable.** Harmless today (sample data only), but they must be gated before the first real deployment. Day 23 should close `/account` and put an admin gate on `/admin` even though admin CRUD stays out of scope.
2. **Two existing e2e tests assert the demo behaviour** (`login, register and forgot password are clearly demo-only`; `admin is labelled demo, noindex, and delete needs confirmation`). When real auth replaces the demo, these must be replaced by equivalent real-behaviour tests, not deleted or weakened. The existing a11y check on `/cart` and demo labels on catalogue pages are unaffected.
3. **CI has no database.** Authentication tests need Postgres, so CI needs either a Postgres service container or a CI Neon branch (see section 3).
4. Known, already documented: `dev` expires on 2026-12-15; production is empty and unmigrated; `pg` prints a `sslmode` notice.

---

## 3. Day 23 plan: real customer authentication and persistent accounts

**Scope.** Registration, login, logout, server-side sessions, protected customer routes, a real profile, password change and reset, email verification, a `role` on users, and a server-side admin gate on `/admin`. **Out of scope** (later days): orders and checkout, cart/wishlist server sync, admin product CRUD, payments, SOC-Lite, social login, MFA.

### 3.1 Recommended approach

**Better Auth, self-hosted, with the Prisma adapter and database-backed sessions in our Neon database.**

Why:
- Users, sessions and accounts live in our own schema, so later orders, addresses, carts and wishlists get real foreign keys and the existing guarded migration workflow applies unchanged.
- Cookie sessions that are revocable server-side, email-and-password with built-in rate limiting, email verification and reset flows, and an admin/roles plugin, so we configure well-tested code instead of writing security-sensitive code.
- It was already the plan of record: `.env.example` reserves `BETTER_AUTH_SECRET`.
- Documented support for our stack: [Better Auth's Next.js integration](https://better-auth.com/docs/1.6/integrations/next) covers Next.js 16's `proxy.ts` (replacing `middleware.ts`) and recommends a cookie-existence check in the proxy with real session validation elsewhere; the [Prisma guide for Better Auth with Next.js](https://www.prisma.io/docs/guides/authentication/better-auth/nextjs) targets Prisma 7 with `@prisma/adapter-pg`, the same driver adapter we use; the [Better Auth Prisma adapter page](https://better-auth.com/docs/adapters/prisma.md) lists Prisma 7 with PostgreSQL.

Alternatives considered:

| Option | Verdict |
|---|---|
| **Neon Auth** (managed Better Auth; [Neon quickstart](https://neon.com/docs/auth/quick-start/nextjs.md)) | Viable and less code, branches with the database. Less control over the user model and roles, ties auth to the Neon service, and `neon.ts` currently sets `auth: false`. Choose it only if minimising code outweighs owning the user tables. **Decision needed.** |
| Auth.js (NextAuth) | Credentials login is a second-class path there (JWT sessions by default, no built-in reset/verify), so we would hand-build the pieces that matter most. Not recommended. |
| Hand-rolled (bcrypt/argon2 + own sessions) | Highest risk for the least benefit. Rejected. |

**Verification gate at the start of Day 23 (before writing feature code).** My search confirmed the Next 16 `proxy.ts` and Prisma 7 adapter support, but did not confirm the password hashing algorithm and parameters, the admin plugin's role configuration, whether the Prisma-backed auth instance can safely be imported in `proxy.ts`, or the exact package versions for Next 16.5.1 / React 19. Confirm all four against the official docs and a throwaway spike; stop and report if any fail.

### 3.2 Database model (migration authored with `migrate diff`, applied to dev only)

New tables, named and mapped like the existing ones (`@@map`, snake_case plural), generated from Better Auth's schema and adapted:

- `users`: `id`, `name`, `email` (unique, stored lower-case; case-insensitive uniqueness enforced by a unique index on `lower(email)`), `emailVerified` (bool), `image?`, `role` (`CUSTOMER` | `ADMIN`, default `CUSTOMER`; CHECK constraint), `createdAt`, `updatedAt`.
- `sessions`: `id`, `userId` (FK, cascade, index), `token` (unique), `expiresAt` (index), `ipAddress?`, `userAgent?`, timestamps.
- `accounts`: provider linkage and the credential password hash (`providerId = 'credential'`), `userId` FK cascade, index.
- `verifications`: `identifier`, `value`, `expiresAt` (index) for email verification and password reset tokens.

Notes: the password hash never leaves `accounts`; no plaintext or reversible password is ever stored. `role` is deliberately a single column now, with room for the finer-grained model below. A later `addresses` table and `orders.userId` FK hang off `users` (Day 24+).

### 3.3 Secure password handling

- Use the library's built-in password hashing (confirm algorithm and cost parameters in the verification gate; target a memory-hard scheme such as scrypt or argon2id, with a per-user salt and constant-time comparison).
- Policy per current NIST guidance: minimum length 10 (allow up to at least 64, cap near 128 to bound hashing cost), no composition rules, paste allowed, optional check against breached passwords (k-anonymity range lookup, no password sent).
- Never log request bodies; never return the hash; generic error messages for sign-in ("Email or password is incorrect") and an identical response for forgot-password whether or not the email exists (no account enumeration).
- Reset and verification tokens: single-use, short expiry (reset 1 hour, verify 24 hours), invalidated after use; password change and reset revoke all other sessions.
- Rate limiting on sign-in, sign-up and reset endpoints, stored in the database (not process memory, because the app is serverless).

### 3.4 Session management

- Opaque session token in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie (with the `__Host-` prefix in production), row in `sessions`, 7-day lifetime with sliding refresh, revocable.
- Server-side session lookup is authoritative; do not rely on a client-readable or signed-only cookie for authorization. Keep cookie caching off for admin checks.
- CSRF: SameSite plus the library's origin check; Server Actions add Next's own origin check; configure `trustedOrigins` for Vercel preview URLs.
- Required env: `BETTER_AUTH_SECRET` (strong random, per environment, never committed) and `BETTER_AUTH_URL`. Add to `.env.example` as comments only.

### 3.5 Logout

A "Sign out" control in the header and account navigation that calls the sign-out endpoint, which deletes the session row and clears the cookie, then redirects home. Protected pages must stop rendering immediately; back-navigation must not show cached private content (`Cache-Control: private, no-store` on authenticated responses).

### 3.6 Protected customer routes

Layered, because a layout check alone is not sufficient in the App Router (layouts do not re-run on every client navigation):
1. `src/proxy.ts`: cheap, optimistic redirect for `/account/*` and `/admin/*` when no session cookie is present. Not an authorization boundary.
2. A server-only data-access layer, `requireUser()` and `requireRole("ADMIN")`, calling the real session lookup, invoked in **every protected page, layout, Server Action and Route Handler**. Unauthenticated: redirect to `/login?next=...`; wrong role: 403/404.
3. The `next` redirect parameter is accepted only as a same-origin relative path (unit-tested).
4. `/account/*` renders the signed-in user's own data; the hardcoded `DEMO_ACCOUNT` is removed from the account pages. Sample orders stay clearly labelled until Day 24 introduces real ones.

### 3.7 Future admin roles and permissions

- Day 23 delivers only a server-enforced `ADMIN` gate on `/admin/*` and a guarded dev-only script to create the first admin (password supplied interactively or via an env var, never committed, refuses non-`dev` branches via the existing guard).
- Define the permission vocabulary now (resource:action, e.g. `product:create|update|delete`, `inventory:adjust`, `order:read|refund`, `customer:read`) using the library's access-control support, mapped to roles `CUSTOMER`, `STAFF` (later) and `ADMIN`. Enforce in each future Server Action, not in the UI.
- An append-only `audit_logs` table (actor, action, target, before/after, timestamp, ip) is required before admin mutations ship; its design belongs to the admin CRUD milestone.

### 3.8 Implementation steps (logical commits; guarded dev branch only)

1. **Verification spike** (see 3.1). Decision gate: Better Auth vs Neon Auth.
2. **Schema and migration** for `users`, `sessions`, `accounts`, `verifications`; DB tests for constraints (unique case-insensitive email, role CHECK, FK cascade).
3. **Auth core**: `src/lib/auth.ts` (server-only), `/api/auth/[...all]` handler, a typed client, env docs.
4. **Real forms**: replace the demo `AuthForm` with real submission, validation (zod, reused style), accessible inline errors, and the loading state; keep the visual design. Remove the "Demo only" copy from the three auth pages.
5. **Sessions, guards and logout**: `proxy.ts`, DAL, protected `/account`, header signed-in state, sign-out.
6. **Email**: verification and password reset with a pluggable sender; console transport in development; a real provider (for example Resend) for deployment.
7. **Roles**: `ADMIN` gate on `/admin`, dev-only admin creation script.
8. **Hardening and docs**: rate-limit checks, security headers, `docs/AUTH.md`, README, `.env.example`.

### 3.9 Tests

- E2E (Playwright, against a database-backed build): register → verified state → sign in → reload keeps session → sign out → protected route redirects; wrong password shows the generic error; duplicate email handled without leaking existence; `/admin` returns the gate for a customer and for an anonymous visitor; `next` redirect rejects absolute URLs.
- DB tests: password column holds a hash (never the plaintext), unique email case-insensitively, session revocation on password change.
- Cookie assertions: `HttpOnly`, `SameSite=Lax`, `Secure` in a production build.
- Accessibility: axe on `/login`, `/register`, `/forgot-password`, `/account`.
- Replace the two demo-only tests (section 2, finding 2) with equivalent real-behaviour tests; do not delete them.
- **CI**: add a Postgres service container (or a dedicated CI Neon branch behind a secret), run `prisma migrate deploy` against it, and run the auth tests there. Without this, auth tests would skip in CI.

### 3.10 Decisions and prerequisites needed from you

1. Better Auth (recommended) or Neon Auth.
2. Email provider and a sender domain (external dependency; needed before verification and reset can work outside the console).
3. Is email verification required before sign-in, or only before checkout?
4. CI approach for database tests: Postgres service container (recommended) or a CI Neon branch.
5. Before Day 23 starts: extend or exempt the `dev` branch from its 2026-12-15 expiry, so it is not lost mid-build.
6. Privacy and consent wording for registration (India's DPDP Act): collect only name and email, with a short consent line and a privacy page.

### 3.11 Risks

- Auth library compatibility drift with Next 16.5.1 and React 19 (mitigated by the verification spike).
- Sessions on a pooled serverless connection: keep queries short, use the pooled URL for the app and the direct URL only for migrations (as now).
- Rate limiting must not live in process memory.
- Replacing the demo auth tests is the largest test churn; do it in the same commit as the real forms so coverage never drops.
