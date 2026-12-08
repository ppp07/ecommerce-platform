# Orders and test checkout

> **Test checkout only.** No payment is processed or collected anywhere. Every order is created with `paymentMode = 'TEST'` and `paymentStatus = 'NOT_COLLECTED'`, enforced by a database CHECK constraint, and every screen labels it as a test order. A real gateway (Razorpay) is a later, separate piece of work.

## Flow

1. `/checkout` requires a **verified** account (server-side; anonymous visitors go to sign-in, unverified customers to verification) and a non-empty cart.
2. The page shows the cart with prices **read from the database**, shipping (free from ₹999, otherwise ₹79) and the GST already included (18%).
3. `placeOrderAction` re-does everything on the server inside one transaction (`src/modules/orders/server.ts`):
   - idempotency: the same checkout key returns the order it already created (double clicks and retries never double-order);
   - the address must belong to the session user;
   - the cart row is locked (`FOR UPDATE`) so concurrent cart edits wait;
   - every product must still be published;
   - the total the browser displayed is compared with the total computed from database prices; a mismatch is refused (`PRICE_CHANGED`);
   - stock is decremented per line with one conditional `UPDATE … WHERE quantity - n >= reserved` (lines in a fixed order, so no deadlocks); a shortage aborts and rolls back **everything**;
   - order, item snapshots (name, SKU, unit price), status history, inventory ledger rows and the emptied cart commit together.
4. Confirmation page `/checkout/confirmation/[id]`, history `/account/orders`, detail `/account/orders/[id]`. Another customer's order id is a 404.

## Statuses

`PENDING → PROCESSING → SHIPPED → DELIVERED`; `PENDING`/`PROCESSING` can be `CANCELLED`. `DELIVERED` and `CANCELLED` are final. Changes are compare-and-set on the current status (two staff members cannot apply conflicting changes). Cancelling returns the stock and writes an `ORDER_CANCEL` ledger row. Customers may cancel only their own `PENDING` orders. Staff (`order:update`) manage everything else from `/admin/orders`; each change is recorded in `order_events` and the admin audit log.

## Data

`orders`, `order_items` (snapshots; money as integer paise with CHECKs: `total = subtotal + shipping`, `lineTotal = unit × qty`, quantity 1–10), `order_events`. Stock is deducted when the order is placed and returned on cancellation (`inventory_items.quantity`; `reserved` stays 0 because there is no payment step to hold stock across).

## Known limitations

- No payment, invoices, refunds, returns or shipping carrier integration.
- Order numbers are random (`APO-XXXXXXXX`), not sequential.
