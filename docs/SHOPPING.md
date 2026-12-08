# Cart, wishlist, profile and addresses

## Model

- `carts` (one per user, with a `version` counter), `cart_items` (unique per cart+product, quantity 1–10 by CHECK), `wishlist_items` (unique per user+product), `addresses` (PIN and phone format CHECKs; at most one default per user via a partial unique index).
- **Prices are never stored on cart rows.** Every read recomputes line totals and the subtotal from the current `products.pricePaise`, and available stock from `inventory_items`.

## Guest → account

Signed out, the cart and wishlist live in this device's `localStorage` (unchanged UX). On sign-in, `StoreSync` calls `syncAfterSignIn`, which **merges** the guest cart into the account cart (quantities add, capped by stock and the 10-per-line limit) and the wishlist (set union), then clears the guest copies. Signing out drops the in-browser mirror; the account cart stays in the database, so it is there on the next sign-in and on any other device. Open tabs re-read from the server when they regain focus.

## Concurrency

- Add/set operations are single `INSERT … ON CONFLICT DO UPDATE` statements, so simultaneous requests cannot create duplicate rows or exceed the limits; the cart row itself is created with `INSERT … ON CONFLICT DO NOTHING` (Prisma's `upsert` races).
- Each mutation increments `carts.version` and returns a snapshot; the browser ignores responses older than what it holds, and sends its own mutations one at a time, in order.
- Wishlist writes are idempotent (`wanted: true/false`), so repeated or racing calls converge.

## Ownership

Every action derives the user from the verified session, never from the request. Address operations are scoped `where: { id, userId }`, so another customer's address behaves as if it does not exist. Tests replay captured requests as other users and as anonymous callers.

## Profile and addresses

- Profile: name, optional Indian mobile number, marketing opt-in (timestamp set/cleared when the choice changes). Email, role and verification are never writable here.
- Addresses: validated server-side (PIN `^[1-9][0-9]{5}$`, 10-digit mobile `^[6-9]…`, state from the official list, control characters and `<>` rejected), max 10 per account. The first address becomes the default; deleting the default promotes the oldest remaining one.

## Limitations

- Changing the sign-in email is not supported yet.
- Cart lines for products that have since been unpublished disappear from the cart view; their rows remain until the cart is next changed.

## Known edge: a hard reload right after a click

Cart and wishlist changes update the UI immediately and are sent to the server in order by a client-side queue. Navigating with links keeps the queue alive, and the "Checkout" buttons wait for it to drain before opening `/checkout`. A **full page load** (typing a URL, reload) within a moment of the click can discard a write that is still in flight; the change is simply not saved and nothing is corrupted. This was found by the journey tests under load, which now wait for the stored row before reloading.
