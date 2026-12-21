# Data architecture

**Implemented (Day 22): the catalogue** in Neon PostgreSQL via Prisma, see [`DATABASE.md`](DATABASE.md). Everything else below is still prepared, not implemented: no auth, no order persistence, no payments. `localStorage` is a demo convenience; it is not a substitute for any of the below.

## Where the seams are

| Concern | Today (demo) | Future |
|---|---|---|
| Catalogue | **Database-backed:** `repository.ts` (Prisma, cached) + async `queries.ts`; `products.ts` is the seed source and the development-only static fallback | Admin edits will write through the repository, so the storefront reflects them |
| Cart | `src/modules/cart/store.ts` (localStorage, key `aporia:demo:cart:v1`) | `CartRepository` (`src/modules/cart/types.ts`) keyed by `CartOwner` (anonymous id or customer id) |
| Wishlist | `src/modules/wishlist/store.ts` (localStorage) | Same owner model, stored server-side |
| Orders | `src/modules/orders/demo-orders.ts` | `Order` rows with **line-item snapshots** and separate fulfilment/payment status |
| Accounts | `src/modules/accounts/*` (fictional customers) | Server-managed users, roles, sessions |
| Admin audit | `src/modules/admin/types.ts` (`AuditLogEntry`) | Append-only table |

## Cart and wishlist across logout/login and devices
1. Anonymous visitors get a random cart id (cookie). Their cart lives server-side from the first add, so a refresh or another tab sees it.
2. On sign-in, **merge** the anonymous cart into the customer's saved cart: sum quantities per product, clamp to `MAX_QTY_PER_LINE` and live stock, then retire the anonymous cart.
3. Signed-in carts and wishlists are read from the server, so they survive logout and sync across devices. Concurrent edits use a version/updatedAt check.
4. Prices are never trusted from the client; the server re-prices every line from the catalogue at checkout.

## Orders
- An order stores a **snapshot** of each line (`productId`, `sku`, `name`, `brand`, `unitPricePaise`, `qty`) so later catalogue edits never change history.
- `status` (fulfilment) and `paymentStatus` are independent. Store provider ids (Razorpay order/payment id) for reconciliation; webhooks, not the browser, confirm payment.
- Order history is a query by `customerId`; `/account/orders` reads it only for the authenticated session.

## Sessions and auth
- Opaque session ids in `httpOnly`, `Secure`, `SameSite=Lax` cookies; rotate on login; revoke on logout/password change; short idle and absolute expiry (`SessionInfo` in `accounts/types.ts`).
- Passwords hashed with a modern KDF (argon2id/scrypt); password reset by single-use, expiring emailed tokens; rate limit auth endpoints.

## Admin authorisation and audit
- `/admin/*` is **unprotected demo UI today**. Before any real deployment: check session + `role === "admin"` in middleware **and** inside every server action/route handler (middleware alone is not enough).
- Every mutation (product create/edit/delete, order status, stock change) writes an `AuditLogEntry` (actor, action, entity, before/after, time, request id) in the same transaction as the change.
- Admin product writes go through the same repository the storefront reads, so changes appear on the storefront after revalidation.

## Imagery
Product visuals are original generated SVG renders (`src/lib/art-svg.ts`) behind `ProductVisual`. They are **not photographs**. To ship photography, add licensed images under `public/products/<slug>/` and set `Product.images` (`src`, `alt`, width/height); `ProductVisual` then uses `next/image` automatically. No third-party or template images are used.
