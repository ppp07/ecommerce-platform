"use client";

import { createMemoryStore } from "@/lib/memory-store";
import type { CartSnapshot } from "@/modules/cart/server";

/**
 * Browser mirror of the signed-in customer's server-side cart and wishlist. `null` means "not signed in
 * (or not synced yet)": the hooks then use the device-local guest stores, exactly as before accounts.
 */
export type AccountState = { userId: string; cart: CartSnapshot; wishlist: string[] };
export const accountState = createMemoryStore<AccountState | null>(null);

/** Runs mutations one at a time, in the order the shopper made them, so the server sees the same order. */
let queue: Promise<unknown> = Promise.resolve();
export const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
};

/** Resolves once every cart/wishlist change the shopper has made so far has reached the server. */
export const flushPending = (): Promise<void> => queue.then(() => undefined, () => undefined);
