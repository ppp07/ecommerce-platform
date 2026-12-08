"use client";

import { useCallback } from "react";

import { createLocalStore } from "@/lib/local-store";
import { accountState, enqueue } from "@/modules/shopping/account-state";
import { fetchWishlist, setWishlist } from "@/modules/cart/actions";

/** Guest wishlist: this device only, used while signed out. Merged into the account on sign-in, then cleared. */
export const guestWishlist = createLocalStore<string[]>("aporia:demo:wishlist:v1", []);

/** Re-reads the account wishlist from the server (page focus, errors). */
export async function refreshAccountWishlist() {
  const cur = accountState.read();
  if (!cur) return;
  const res = await fetchWishlist();
  if (res.ok) accountState.set({ ...cur, wishlist: res.ids });
}

/** Signed out: device-local list. Signed in: the account wishlist in the database (survives sign-out, follows you across devices). */
export function useWishlist() {
  const guestIds = guestWishlist.useStore();
  const acct = accountState.useStore();
  const ids = acct ? acct.wishlist : guestIds;

  const toggle = useCallback((id: string) => {
    const account = accountState.read();
    if (account) {
      const wanted = !account.wishlist.includes(id);
      accountState.set({ ...account, wishlist: wanted ? [...account.wishlist, id] : account.wishlist.filter((x) => x !== id) });
      void enqueue(() => setWishlist(id, wanted)).then((res) => {
        const cur = accountState.read();
        if (cur && res.ok) accountState.set({ ...cur, wishlist: res.ids });
      }, refreshAccountWishlist);
      return;
    }
    const cur = guestWishlist.read();
    guestWishlist.set(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  }, []);
  const has = useCallback((id: string) => ids.includes(id), [ids]);
  return { ids, count: ids.length, has, toggle, signedIn: Boolean(acct) };
}
