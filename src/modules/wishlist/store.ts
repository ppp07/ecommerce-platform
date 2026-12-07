"use client";

import { useCallback } from "react";

import { createLocalStore } from "@/lib/local-store";

/**
 * Wishlist (demo). Same rules as the cart: today device-local; later stored per customer,
 * surviving logout/login and syncing across devices (merge guest list on login).
 */
export type WishlistRecord = { customerId: string; productIds: string[]; updatedAt: string; version: number };

const store = createLocalStore<string[]>("aporia:demo:wishlist:v1", []);

export function useWishlist() {
  const ids = store.useStore();
  const toggle = useCallback((id: string) => {
    const cur = store.read();
    store.set(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  }, []);
  const has = useCallback((id: string) => ids.includes(id), [ids]);
  return { ids, count: ids.length, has, toggle };
}
