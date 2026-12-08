"use client";

import Link from "next/link";

import { CheckoutLink } from "@/components/store/checkout-link";
import { CartLines } from "@/components/store/cart-lines";
import { Price } from "@/components/store/price";
import { Recommendations } from "@/components/store/recommendations";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useCart } from "@/modules/cart/store";

export function CartPageView() {
  const { lines, count, subtotalPaise, clear, signedIn } = useCart();
  return (
    <div className="container-wide pb-20">
      {lines.length === 0 ? (
        <div className="max-w-xl py-6">
          <h2 className="display-md text-display-md">Your cart is empty.</h2>
          <p className="mt-3 text-lg text-mute">Nothing in it yet. Browse the shop and add something that makes you ask a question.</p>
          <Link href="/shop" className={cn(buttonVariants({ size: "lg" }), "mt-6")}>Browse the shop</Link>
        </div>
      ) : (
        <div className="grid gap-10 lg:grid-cols-[1.5fr_1fr]">
          <div>
            <CartLines />
            <button type="button" onClick={clear} className="spec mt-4 min-h-11 text-mute underline underline-offset-4 hover:text-ink">Clear cart</button>
          </div>
          <aside aria-label="Order summary" className="h-fit rounded-(--radius-tile) bg-sand p-6 lg:sticky lg:top-28">
            <h2 className="font-display text-2xl font-bold tracking-tight">Summary</h2>
            <dl className="mt-4 space-y-2">
              <div className="flex justify-between"><dt>Items ({count})</dt><dd><Price paise={subtotalPaise} /></dd></div>
              <div className="flex justify-between text-mute"><dt>Shipping</dt><dd className="spec">At checkout</dd></div>
            </dl>
            <div className="mt-4 flex justify-between border-t border-ink pt-4 text-xl"><span>Subtotal</span><Price paise={subtotalPaise} /></div>
            <p className="spec mt-1 text-mute">Inclusive of GST.</p>
            <CheckoutLink className={cn(buttonVariants({ size: "lg" }), "mt-6 w-full")} aria-describedby="cart-checkout-note">Checkout</CheckoutLink>
            <p id="cart-checkout-note" className="spec mt-2 text-center text-mute">{signedIn ? "Shipping is added at checkout. This is a test checkout: no payment is taken." : "You will be asked to sign in. Your cart comes with you. Test checkout: no payment is taken."}</p>
          </aside>
        </div>
      )}
      <div className="mt-16"><Recommendations excludeIds={lines.map((l) => l.product.id)} /></div>
    </div>
  );
}
