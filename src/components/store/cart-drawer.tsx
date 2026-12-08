"use client";

import Link from "next/link";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";

import { CartLines } from "@/components/store/cart-lines";
import { useStoreUI } from "@/components/store/cart-feedback";
import { CheckoutLink } from "@/components/store/checkout-link";
import { Price } from "@/components/store/price";
import { Recommendations } from "@/components/store/recommendations";
import { buttonVariants } from "@/components/ui/button";
import { useCart } from "@/modules/cart/store";
import { cn } from "@/lib/utils";

export function CartDrawer() {
  const { drawerOpen, setDrawerOpen } = useStoreUI();
  const { lines, count, subtotalPaise, signedIn } = useCart();
  const close = () => setDrawerOpen(false);

  return (
    <Dialog.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[60] bg-ink/50 transition-opacity duration-300 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed inset-y-0 right-0 z-[61] flex w-full max-w-md flex-col overscroll-contain bg-ivory shadow-2xl outline-none transition-transform duration-400 ease-(--ease-out-expo) data-[ending-style]:translate-x-full data-[starting-style]:translate-x-full">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <Dialog.Title className="font-display text-2xl font-bold tracking-tight">
              Your cart <span className="spec tnum text-mute">({count})</span>
            </Dialog.Title>
            <Dialog.Close className="inline-flex size-11 items-center justify-center rounded-full hover:bg-sand" aria-label="Close cart">
              <X className="size-6" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">Items in your cart, with quantity controls.</Dialog.Description>

          <div className="flex-1 overflow-y-auto px-5">
            <p className="spec my-4 rounded-(--radius-card) bg-sand px-3 py-2 text-mute">
              {signedIn ? "Saved to your account, so it is here on every device." : "Saved on this device. Sign in at checkout and it comes with you."}
            </p>
            {lines.length === 0 ? (
              <div className="py-10 text-center">
                <p className="display-md text-display-md">Nothing here yet.</p>
                <p className="mx-auto mt-3 max-w-xs text-mute">Questions start with curiosity. Add something that makes you ask one.</p>
                <Link href="/shop" onClick={close} className={cn(buttonVariants({ size: "md" }), "mt-6")}>
                  Browse the shop
                </Link>
              </div>
            ) : (
              <CartLines onNavigate={close} />
            )}
            <div className="py-8">
              <Recommendations excludeIds={lines.map((l) => l.product.id)} onNavigate={close} compact />
            </div>
          </div>

          {lines.length > 0 && (
            <div className="border-t border-line bg-ivory px-5 py-4">
              <div className="flex items-baseline justify-between">
                <span>Subtotal</span>
                <Price paise={subtotalPaise} className="text-xl" />
              </div>
              <p className="spec mt-1 text-mute">Inclusive of GST. Shipping is calculated at checkout.</p>
              <div className="mt-4 grid gap-2">
                <Link href="/cart" onClick={close} className={buttonVariants({ variant: "outline", size: "md" })}>
                  View full cart
                </Link>
                <CheckoutLink onNavigate={close} className={cn(buttonVariants({ size: "md" }))} aria-describedby="checkout-note">
                  Checkout
                </CheckoutLink>
                <p id="checkout-note" className="spec text-center text-mute">Test checkout: no payment is taken.</p>
              </div>
            </div>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
