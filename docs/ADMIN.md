# Admin console

Reachable at `/admin` for signed-in **STAFF** and **ADMIN** accounts only. `/admin/login` is the one public admin route.

## Roles

| Permission | STAFF | ADMIN |
|---|---|---|
| View products, categories, overview | yes | yes |
| Create/edit products, categories | no | yes |
| Publish, unpublish, archive | no | yes |
| Set/adjust inventory | yes | yes |
| View orders / update status | yes | yes |
| Customers list, audit trail | no | yes |
| Disable or re-enable an account (`user:disable`) | no | yes |

Customers get a **404** on every admin URL (the area's existence is not confirmed). Authorization is enforced on the server in each page and each Server Action (`src/lib/auth/session.ts`, `src/lib/permissions.ts`); hiding a button is never the control.

## First admin (no public admin registration)

```bash
ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" pnpm admin:bootstrap   # password is prompted, hidden
pnpm admin:promote someone@example.com STAFF      # or ADMIN / CUSTOMER
```

- Runs only against an allow-listed Neon branch (same guard as migrations; never production).
- `bootstrap` refuses if any ADMIN already exists, applies the app's password policy, creates a verified account and an audit record.
- `promote` ends the user's sessions and refuses to demote the last ADMIN.
- Do not commit passwords. `ADMIN_PASSWORD` may be set in the shell for automation, but prefer the prompt.

## Disabling accounts (Day 38)

On **Customers** an administrator can disable any account except their own, with an optional note (max 200 characters, kept in the audit log, never shown to the account holder), and re-enable it later. Orders and data are kept; nothing is deleted.

- **Immediate:** the account's sessions are deleted in the same transaction that sets `status = 'DISABLED'`. A copied session cookie stops working at once. If a session ever survived (for example one created in the instant of disabling), the next request refuses it and removes it.
- **Sign-in:** right credentials on a disabled account get "This account has been disabled" (only after the password verified); wrong credentials and unknown emails still get the one generic message. The attempt is reported to SOC-Lite as `login_failed` with reason `account_disabled`.
- **Last administrator:** the last *active* administrator can never be disabled. The check locks every active administrator row in one ordered statement, so two administrators disabling each other at the same moment cannot both succeed (proved by `tests/db/account-status.spec.ts`; removing the lock makes that test fail). `pnpm admin:promote` applies the same rule when demoting.
- **Audit:** `user.disable` / `user.enable` in `audit_logs` (actor, target, role, from/to, note) and an `admin_action` security event.
- **Not included:** account deletion, a reason shown to the user, scheduled or automatic disabling, a self-service "close my account", and bulk actions.
- Re-enabling does not restore sessions; the person signs in again. If every administrator were ever lost (for example by direct database changes), recovery needs a database operator, not this screen.

## Catalogue behaviour

- Products are **DRAFT** (admin only), **PUBLISHED** (storefront) or **ARCHIVED** (hidden, kept for order history). There is deliberately **no hard delete**.
- Publishing requires at least one image and a stock record.
- Price is entered in rupees and stored as integer paise (`4999.50` → `499950`); validation mirrors the database CHECK constraints (price > 0, compare-at > price, ≤ ₹1 crore).
- Images are paths under `/public/products` or `/public/renders` (png/jpg/webp/avif, no traversal, alt text required). **Direct uploads are not enabled** (needs object storage); this is a documented limitation.
- Categories: name, slug, description, order. The slug is locked once a category has products. The built-in five collections keep their bespoke artwork; new categories get a neutral collection page and are not added to the main navigation.
- Every write also writes an `audit_logs` row in the same transaction; stock changes write `inventory_movements`.
- Storefront refresh after each write: `updateTag("catalogue")` + `revalidatePath("/", "layout")`; product and collection pages render on demand for new slugs.

## Inventory safety

- *Set stock* is compare-and-set against the quantity the admin was looking at; a stale edit is refused with the current value.
- *Adjust* is a single atomic `UPDATE … WHERE quantity + delta >= reserved`, so concurrent changes cannot oversell or go negative. The database also enforces `quantity >= 0` and `reserved <= quantity`.

## Known limitations

- Re-running `pnpm db:seed` re-syncs catalogue content from the seed source and would overwrite admin edits to seeded products (inventory is create-only and is not touched).
- Admin orders pages show sample data until Stage 22.9.
