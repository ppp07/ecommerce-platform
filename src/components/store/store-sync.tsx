"use client";

import { useEffect, useRef } from "react";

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
  const running = useRef<string | null>(null);
  const current = useRef<string | undefined>(undefined);
  useEffect(() => {
    current.current = userId; // lets an in-flight sync check the signed-in user has not changed
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      accountState.set(null);
      delete document.documentElement.dataset.accountReady;
      return;
    }
    if (running.current === userId) return; // a sync for this user is already in flight: never run two at once
    running.current = userId;
    void (async () => {
      try {
        // Hand the guest cart to the server. The guest copy stays visible while the request runs; afterwards exactly
        // what was sent is removed. Anything added meanwhile is still in the guest store, so go round again: no click is lost.
        for (let round = 0; round < 3; round++) {
          const cart = guestCart.read();
          const wish = guestWishlist.read();
          const res = await syncAfterSignIn(cart, wish);
          if (!res.ok) return; // guest items stay put; retried on the next focus
          guestCart.set(subtract(guestCart.read(), cart));
          guestWishlist.set(guestWishlist.read().filter((id) => !wish.includes(id)));
          if (current.current === userId) {
            accountState.set({ userId, cart: res.cart, wishlist: res.wishlist });
            document.documentElement.dataset.accountReady = "1"; // lets tests (and tooling) know cart actions now go to the account
          }
          if (guestCart.read().length === 0 && guestWishlist.read().length === 0) return;
        }
      } catch {
        /* leave the guest copy untouched; the next focus retries */
      } finally {
        running.current = null;
      }
    })();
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

/** `have` minus `sent`, per product (a line disappears when everything in it was sent). */
function subtract(have: { productId: string; qty: number }[], sent: { productId: string; qty: number }[]) {
  const sentQty = new Map(sent.map((l) => [l.productId, l.qty]));
  return have.flatMap((l) => {
    const left = l.qty - (sentQty.get(l.productId) ?? 0);
    return left > 0 ? [{ productId: l.productId, qty: left }] : [];
  });
}
