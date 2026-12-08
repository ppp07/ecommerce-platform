"use client";

import { useCallback, useMemo } from "react";

import { createLocalStore } from "@/lib/local-store";
import { useCatalogue } from "@/components/store/catalogue-provider";
import { accountState, enqueue } from "@/modules/shopping/account-state";
import { addToCart, clearCart, fetchCart, removeFromCart, setCartQty, type CartResult } from "./actions";
import { MAX_QTY_PER_LINE, type CartLine } from "./types";

/** Guest cart: this device only, used while signed out. Merged into the account on sign-in, then cleared. */
export const guestCart = createLocalStore<CartLine[]>("aporia:demo:cart:v1", []);
const store = guestCart;

const clamp = (q: number, stock?: number) => Math.max(0, Math.min(q, MAX_QTY_PER_LINE, stock ?? MAX_QTY_PER_LINE));

/** Applies a server response if it is newer than what the browser holds (responses can arrive out of order). */
function applyServerCart(res: CartResult) {
  const cur = accountState.read();
  if (!cur) return;
  if (res.ok && res.cart.version >= cur.cart.version) accountState.set({ ...cur, cart: res.cart });
}

/** Re-reads the account cart from the server (page focus, errors). */
export async function refreshAccountCart() {
  if (accountState.read()) applyServerCart(await fetchCart());
}

/**
 * Cart hook. Signed out: the device-local guest cart. Signed in: the server-side cart, updated optimistically
 * and reconciled with the server's answer, so the quantities and subtotal shown are the server's.
 */
export function useCart() {
  const guestLines = store.useStore();
  const acct = accountState.useStore();
  const { byId } = useCatalogue();

  const add = useCallback((productId: string, qty = 1) => {
    const stock = byId(productId)?.stock;
    if (!stock) return;
    if (accountState.read()) {
      patchLine(productId, (q) => clamp(q + qty, stock), byId(productId)?.pricePaise);
      void enqueue(() => addToCart(productId, qty)).then(applyServerCart, refreshAccountCart);
      return;
    }
    const cur = store.read();
    const found = cur.find((l) => l.productId === productId);
    store.set(found ? cur.map((l) => (l.productId === productId ? { ...l, qty: clamp(l.qty + qty, stock) } : l)) : [...cur, { productId, qty: clamp(qty, stock) }]);
  }, [byId]);

  const setQty = useCallback((productId: string, qty: number) => {
    const stock = byId(productId)?.stock;
    const q = clamp(qty, stock);
    if (accountState.read()) {
      patchLine(productId, () => q, byId(productId)?.pricePaise);
      void enqueue(() => setCartQty(productId, q)).then(applyServerCart, refreshAccountCart);
      return;
    }
    store.set(q === 0 ? store.read().filter((l) => l.productId !== productId) : store.read().map((l) => (l.productId === productId ? { ...l, qty: q } : l)));
  }, [byId]);

  const remove = useCallback((productId: string) => {
    if (accountState.read()) {
      patchLine(productId, () => 0);
      void enqueue(() => removeFromCart(productId)).then(applyServerCart, refreshAccountCart);
      return;
    }
    store.set(store.read().filter((l) => l.productId !== productId));
  }, []);

  const clear = useCallback(() => {
    if (accountState.read()) {
      const cur = accountState.read()!;
      accountState.set({ ...cur, cart: { ...cur.cart, lines: [], count: 0, subtotalPaise: 0 } });
      void enqueue(() => clearCart()).then(applyServerCart, refreshAccountCart);
      return;
    }
    store.set([]);
  }, []);

  const detailed = useMemo(() => {
    if (acct) {
      return acct.cart.lines.flatMap((l) => {
        const product = byId(l.productId);
        return product ? [{ productId: l.productId, qty: l.qty, product, lineTotalPaise: l.lineTotalPaise }] : [];
      });
    }
    return guestLines.flatMap((l) => {
      const product = byId(l.productId);
      return product ? [{ ...l, product, lineTotalPaise: product.pricePaise * l.qty }] : [];
    });
  }, [acct, guestLines, byId]);
  const count = detailed.reduce((n, l) => n + l.qty, 0);
  const subtotalPaise = detailed.reduce((n, l) => n + l.lineTotalPaise, 0);

  return { lines: detailed, count, subtotalPaise, signedIn: Boolean(acct), add, setQty, remove, clear };
}

/** Optimistic local edit of the account cart: instant UI while the server call is in flight. */
function patchLine(productId: string, next: (qty: number) => number, catalogueUnitPaise = 0) {
  const cur = accountState.read();
  if (!cur) return;
  const existing = cur.cart.lines.find((l) => l.productId === productId);
  const qty = next(existing?.qty ?? 0);
  const unit = existing?.unitPaise ?? catalogueUnitPaise;
  const lines = qty <= 0
    ? cur.cart.lines.filter((l) => l.productId !== productId)
    : existing
      ? cur.cart.lines.map((l) => (l.productId === productId ? { ...l, qty, lineTotalPaise: unit * qty } : l))
      : [...cur.cart.lines, { productId, qty, unitPaise: unit, lineTotalPaise: unit * qty, available: qty }];
  accountState.set({ ...cur, cart: { ...cur.cart, lines, count: lines.reduce((n, l) => n + l.qty, 0), subtotalPaise: lines.reduce((n, l) => n + l.lineTotalPaise, 0) } });
}
