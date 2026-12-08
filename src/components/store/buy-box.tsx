"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { useStoreUI } from "@/components/store/cart-feedback";
import { QtyStepper } from "@/components/store/qty-stepper";
import { WishlistButton } from "@/components/store/wishlist-button";
import { Button } from "@/components/ui/button";
import { useCart } from "@/modules/cart/store";
import type { Product } from "@/modules/catalog/types";

export function BuyBox({ product }: { product: Product }) {
  const [qty, setQty] = useState(1);
  const ref = useRef<HTMLButtonElement>(null);
  const { addToCart, setDrawerOpen } = useStoreUI();
  const { add } = useCart();
  const out = product.stock === 0;
  const stockText = out ? "Sold out" : product.stock <= 5 ? `Only ${product.stock} left` : "In stock";

  return (
    <div className="space-y-4">
      <p className={`spec ${out ? "text-coral-deep" : product.stock <= 5 ? "text-coral-deep" : "text-mute"}`} role="status">{stockText}</p>
      <div className="flex flex-wrap items-center gap-3">
        {!out && <QtyStepper qty={qty} max={product.stock} name={product.name} onChange={(q) => setQty(Math.max(1, q))} />}
        <Button
          ref={ref}
          size="lg"
          disabled={out}
          className="min-w-48 flex-1 sm:flex-none"
          data-cursor="Add"
          aria-label={out ? `${product.name} is sold out` : `Add ${product.name} to cart`}
          onClick={() => {
            const r = ref.current?.getBoundingClientRect();
            addToCart(product, r);
            if (qty > 1) add(product.id, qty - 1); // fly-to-cart adds the first unit
          }}
        >
          {out ? "Sold out" : "Add to cart"}
        </Button>
        <WishlistButton productId={product.id} name={product.name} className="size-14 border border-line" />
      </div>
      <p className="spec text-mute">
        Demonstration listing: checkout is a test and no payment is taken. <button type="button" className="underline underline-offset-4" onClick={() => setDrawerOpen(true)}>Open cart</button> or{" "}
        <Link href="/cart" className="underline underline-offset-4">view full cart</Link>.
      </p>
    </div>
  );
}
