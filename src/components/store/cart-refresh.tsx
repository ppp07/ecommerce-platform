"use client";

import { useEffect } from "react";

import { refreshAccountCart } from "@/modules/cart/store";

/** After an order, the browser's copy of the cart is stale: re-read it (the server emptied it). Renders nothing. */
export function CartRefresh() {
  useEffect(() => {
    void refreshAccountCart();
  }, []);
  return null;
}
