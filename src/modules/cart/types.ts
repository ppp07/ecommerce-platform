/**
 * Cart domain types.
 *
 * TODAY (frontend milestone): a guest cart held in localStorage on one device.
 * LATER (database milestone), these must hold:
 *  - the cart is stored server-side per customer and SURVIVES logout/login;
 *  - it SYNCS across devices;
 *  - on login, the guest cart is MERGED into the account cart (sum quantities, cap by stock);
 *  - prices are never trusted from the client: totals are recomputed server-side from the catalogue,
 *    and an order stores line-item SNAPSHOTS (see modules/orders/types.ts).
 */
export type CartLine = { productId: string; qty: number };

export type CartOwner =
  | { kind: "guest"; deviceId: string }
  | { kind: "customer"; customerId: string };

/** Shape of the future persisted record. */
export type CartRecord = {
  id: string;
  owner: CartOwner;
  lines: CartLine[];
  updatedAt: string;
  /** Optimistic-concurrency counter for multi-device sync. */
  version: number;
};

/** Contract the UI depends on. LocalCartRepository implements it now; a server-backed one later. */
export interface CartRepository {
  getLines(): CartLine[];
  add(productId: string, qty?: number): void;
  setQty(productId: string, qty: number): void;
  remove(productId: string): void;
  clear(): void;
}

export const MAX_QTY_PER_LINE = 10;
