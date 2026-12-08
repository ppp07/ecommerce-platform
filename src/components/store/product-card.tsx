"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { useRef, useState } from "react";
import { Eye, Plus, RotateCw } from "lucide-react";

import { EASE } from "@/components/motion/reveal";
import { useStoreUI } from "@/components/store/cart-feedback";
import { Price } from "@/components/store/price";
import { ProductVisual } from "@/components/store/product-visual";
import { WishlistButton } from "@/components/store/wishlist-button";
import { Button } from "@/components/ui/button";
import { badgesFor } from "@/modules/catalog/queries";
import type { Product } from "@/modules/catalog/types";
import { hasProductRender, hasRender, productBg } from "@/lib/renders";

/**
 * Product card conventions
 * - The whole card is one link (stretched title link); buttons sit above it (z-10).
 * - Two views. Mouse hover swaps to the detail view; touch and keyboard users get an explicit
 *   "Switch view" button, so nothing is hover-only.
 * - Quick view opens a shared dialog; wishlist is a toggle; Add runs the fly-to-cart feedback.
 * - Demo listings are always badged. Hover lifts 4px; press compresses (Motion ignores touch hover).
 */
export function ProductCard({ product }: { product: Product }) {
  const [hovered, setHovered] = useState(false);
  const [alt, setAlt] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  const { addToCart, openQuickView } = useStoreUI();
  const detail = hovered || alt;
  const soldOut = product.stock === 0;
  const photo = !!product.images?.[0]?.src || hasProductRender(product.slug) || hasRender(product.art.kind);
  const pad = photo ? "" : "p-9";
  const shadow = photo ? "" : "drop-shadow-[0_16px_14px_rgba(23,23,23,0.2)]";
  const badges = badgesFor(product);

  return (
    <motion.article
      className="group relative flex h-full flex-col"
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.985 }}
      transition={{ duration: 0.3, ease: EASE }}
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
    >
      <div className="relative aspect-[4/5] overflow-hidden rounded-(--radius-tile)" style={{ background: productBg(product) }}>
        <span className="spec absolute top-3 left-3 z-10 rounded-full bg-ink px-2.5 py-1 text-ivory">Demo listing</span>
        <div className="absolute top-2 right-2 z-10">
          <WishlistButton productId={product.id} name={product.name} />
        </div>

        <motion.div
          className={`absolute inset-0 ${pad}`}
          animate={detail ? { opacity: 0, scale: 0.88, y: -14 } : { opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE }}
        >
          <div className={`relative h-full w-full ${shadow}`}>
            <ProductVisual product={product} view={0} />
          </div>
        </motion.div>
        <motion.div
          data-testid="art-detail"
          className={`absolute inset-0 ${pad}`}
          initial={false}
          animate={detail ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 1.12, y: 16 }}
          transition={{ duration: 0.45, ease: EASE }}
        >
          <div className={`relative h-full w-full ${shadow}`}>
            <ProductVisual product={product} view={1} />
          </div>
        </motion.div>

        {badges.length > 0 && (
          <ul className="absolute bottom-3 left-3 z-10 flex flex-wrap gap-1.5" aria-label="Badges">
            {badges.map((b) => (
              <li key={b} className={`spec rounded-full px-2.5 py-1 ${b === "Sold out" ? "bg-ink text-ivory" : b === "Sale" ? "bg-coral text-ink" : "bg-lime text-ink"}`}>
                {b}
              </li>
            ))}
          </ul>
        )}

        <div className="absolute right-2 bottom-2 z-10 flex gap-1.5">
          <button
            type="button"
            onClick={() => openQuickView(product)}
            aria-label={`Quick view ${product.name}`}
            data-cursor="Quick view"
            className="inline-flex size-11 items-center justify-center rounded-full bg-ivory/90 text-ink transition-colors hover:bg-ink hover:text-ivory"
          >
            <Eye className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setAlt((v) => !v)}
            aria-pressed={alt}
            aria-label={`Switch view of ${product.name}`}
            className="inline-flex size-11 items-center justify-center rounded-full bg-ivory/90 text-ink transition-colors hover:bg-ink hover:text-ivory"
          >
            <RotateCw className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-1 flex-col gap-2">
        <p className="spec text-mute">{product.brand}</p>
        <h3 className="font-display text-xl leading-tight font-semibold tracking-tight">
          <Link href={`/products/${product.slug}`} data-cursor="View" className="after:absolute after:inset-0 after:content-['']">
            {product.name}
          </Link>
        </h3>
        <ul className="spec flex flex-wrap gap-x-3 text-mute">
          {product.highlights.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        <div className="mt-auto flex items-center justify-between gap-3 pt-3">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <Price paise={product.pricePaise} className="text-lg" />
            {product.compareAtPaise && <Price paise={product.compareAtPaise} className="text-sm text-mute line-through" />}
          </div>
          <Button
            ref={addRef}
            variant="outline"
            size="sm"
            className="relative z-10"
            disabled={soldOut}
            aria-label={soldOut ? `${product.name} is sold out` : `Add ${product.name} to cart`}
            onClick={() => {
              const r = addRef.current?.getBoundingClientRect();
              addToCart(product, r);
            }}
          >
            {soldOut ? "Sold out" : (<><Plus aria-hidden="true" /> Add</>)}
          </Button>
        </div>
      </div>
    </motion.article>
  );
}
