"use client";

import { useEffect } from "react";

import { authClient } from "@/lib/auth/client";
import { syncAfterSignIn } from "@/modules/cart/actions";
import { refreshAccountCart, guestCart } from "@/modules/cart/store";
import { guestWishlist, refreshAccountWishlist } from "@/modules/wishlist/store";
import { accountState } from "@/modules/shopping/account-state";

/**
 * Connects the browser to the signed-in customer's server-side cart and wishlist. Renders nothing.
 *  - On sign-in: merges the device's guest cart and wishlist into the account (quantities add up, capped by
 *    stock), then clears the guest copies so nothing is counted twice.
 *  - On sign-out: drops the in-memory mirror. The cart stays safe in the database for the next sign-in.
 *  - On tab focus: re-reads both from the server so another device's changes show up.
 * The shop pages themselves stay static; nothing here makes them depend on the session.
 */
export function StoreSync() {
  const { data } = authClient.useSession();
  const userId = data?.user.id;

  useEffect(() => {
    if (!userId) {
      accountState.set(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const res = await syncAfterSignIn(guestCart.read(), guestWishlist.read());
      if (cancelled || !res.ok) return;
      guestCart.set([]);
      guestWishlist.set([]);
      accountState.set({ userId, cart: res.cart, wishlist: res.wishlist });
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshAccountCart();
        void refreshAccountWishlist();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [userId]);

  return null;
}
