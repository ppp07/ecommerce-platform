"use client";

import Link from "next/link";
import { Dialog } from "@base-ui/react/dialog";
import { useRef, useState } from "react";
import { X } from "lucide-react";

import { useStoreUI } from "@/components/store/cart-feedback";
import { Price } from "@/components/store/price";
import { ProductVisual } from "@/components/store/product-visual";
import { WishlistButton } from "@/components/store/wishlist-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { badgesFor } from "@/modules/catalog/queries";
import { productBg } from "@/lib/renders";

/** One shared quick-view dialog for every card (keeps the DOM light). */
export function QuickViewDialog() {
  const { quickView: p, closeQuickView, addToCart } = useStoreUI();
  const [view, setView] = useState<0 | 1>(0);
  const addRef = useRef<HTMLButtonElement>(null);

  return (
    <Dialog.Root open={!!p} onOpenChange={(o) => { if (!o) { closeQuickView(); setView(0); } }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[60] bg-ink/50 transition-opacity duration-300 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-[61] max-h-[92dvh] w-[min(56rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-(--radius-tile) bg-ivory p-4 shadow-2xl outline-none transition-[opacity,scale] duration-300 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 sm:p-6">
          {p && (
            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <div className="relative aspect-square rounded-(--radius-tile) p-8" style={{ background: productBg(p) }}>
                  <ProductVisual product={p} view={view} sizes="(min-width: 768px) 28rem, 90vw" />
                </div>
                <div className="mt-3 flex gap-2" role="group" aria-label="Product views">
                  {([0, 1] as const).map((v) => (
                    <button key={v} type="button" aria-pressed={view === v} aria-label={v === 0 ? "Front view" : "Detail view"} onClick={() => setView(v)} className={cn("relative size-16 rounded-(--radius-card) p-1.5 outline-offset-2", view === v ? "ring-2 ring-ink" : "opacity-70 hover:opacity-100")} style={{ background: productBg(p) }}>
                      <ProductVisual product={p} view={v} sizes="64px" />
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="spec text-mute">{p.brand} · Demo listing</p>
                    <Dialog.Title className="mt-1 font-display text-3xl leading-tight font-bold tracking-tight">{p.name}</Dialog.Title>
                  </div>
                  <Dialog.Close className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-sand" aria-label="Close quick view">
                    <X className="size-6" aria-hidden="true" />
                  </Dialog.Close>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {badgesFor(p).map((b) => (
                    <span key={b} className="spec rounded-full bg-lime px-2.5 py-1 text-ink">{b}</span>
                  ))}
                </div>
                <Dialog.Description className="mt-4 text-mute">{p.description}</Dialog.Description>
                <dl className="spec mt-5 divide-y divide-line border-y border-line">
                  {p.specs.slice(0, 4).map((s) => (
                    <div key={s.label} className="flex justify-between gap-4 py-2">
                      <dt className="text-mute">{s.label}</dt>
                      <dd className="text-right">{s.value}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-6 flex items-center justify-between gap-3">
                  <div className="flex items-baseline gap-2">
                    <Price paise={p.pricePaise} className="text-2xl" />
                    {p.compareAtPaise && <Price paise={p.compareAtPaise} className="text-sm text-mute line-through" />}
                  </div>
                  <WishlistButton productId={p.id} name={p.name} className="border border-line" />
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <Button
                    ref={addRef}
                    disabled={p.stock === 0}
                    onClick={() => {
                      const r = addRef.current?.getBoundingClientRect();
                      addToCart(p, r);
                      closeQuickView();
                    }}
                  >
                    {p.stock === 0 ? "Sold out" : "Add to cart"}
                  </Button>
                  <Link href={`/products/${p.slug}`} onClick={closeQuickView} className={buttonVariants({ variant: "outline" })}>
                    Full details
                  </Link>
                </div>
              </div>
            </div>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
