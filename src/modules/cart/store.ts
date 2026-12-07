"use client";

import { useCallback, useMemo } from "react";

import { createLocalStore } from "@/lib/local-store";
import { getProductById } from "@/modules/catalog/queries";
import { MAX_QTY_PER_LINE, type CartLine } from "./types";

const store = createLocalStore<CartLine[]>("aporia:demo:cart:v1", []);

const clamp = (q: number, stock?: number) => Math.max(0, Math.min(q, MAX_QTY_PER_LINE, stock ?? MAX_QTY_PER_LINE));

/** Local (demo) implementation of CartRepository, exposed as a hook. */
export function useCart() {
  const lines = store.useStore();

  const add = useCallback((productId: string, qty = 1) => {
    const stock = getProductById(productId)?.stock;
    if (!stock) return;
    const cur = store.read();
    const found = cur.find((l) => l.productId === productId);
    store.set(found ? cur.map((l) => (l.productId === productId ? { ...l, qty: clamp(l.qty + qty, stock) } : l)) : [...cur, { productId, qty: clamp(qty, stock) }]);
  }, []);

  const setQty = useCallback((productId: string, qty: number) => {
    const stock = getProductById(productId)?.stock;
    const q = clamp(qty, stock);
    store.set(q === 0 ? store.read().filter((l) => l.productId !== productId) : store.read().map((l) => (l.productId === productId ? { ...l, qty: q } : l)));
  }, []);

  const remove = useCallback((productId: string) => store.set(store.read().filter((l) => l.productId !== productId)), []);
  const clear = useCallback(() => store.set([]), []);

  const detailed = useMemo(
    () =>
      lines.flatMap((l) => {
        const product = getProductById(l.productId);
        return product ? [{ ...l, product, lineTotalPaise: product.pricePaise * l.qty }] : [];
      }),
    [lines],
  );
  const count = detailed.reduce((n, l) => n + l.qty, 0);
  const subtotalPaise = detailed.reduce((n, l) => n + l.lineTotalPaise, 0);

  return { lines: detailed, count, subtotalPaise, add, setQty, remove, clear };
}
