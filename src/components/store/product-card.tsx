"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { useRef, useState } from "react";
import { Plus, RotateCw } from "lucide-react";

import { EASE } from "@/components/motion/reveal";
import { Price } from "@/components/store/price";
import { ProductArt } from "@/components/store/product-art";
import { useCartFeedback } from "@/components/store/cart-feedback";
import { Button } from "@/components/ui/button";
import type { DemoProduct } from "@/modules/catalog/demo-products";

/**
 * Product card conventions
 * - The whole card is one link (stretched title link); buttons sit above it.
 * - Two views of the product. Hover (mouse) swaps to the detail view; touch and
 *   keyboard users get an explicit "Switch view" toggle: no hover-only content.
 * - Hover lifts the card 4px; press compresses it. Motion ignores hover on touch.
 * - Demo listings are always badged.
 */
export function ProductCard({ product }: { product: DemoProduct }) {
  const [hovered, setHovered] = useState(false);
  const [alt, setAlt] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  const { add } = useCartFeedback();
  const detail = hovered || alt;

  return (
    <motion.article
      className="group relative flex h-full flex-col"
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.985 }}
      transition={{ duration: 0.3, ease: EASE }}
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
    >
      <div
        className="relative aspect-[4/5] overflow-hidden rounded-(--radius-tile)"
        style={{ background: product.tile }}
      >
        <span className="spec absolute top-3 left-3 z-10 rounded-full bg-ink px-2.5 py-1 text-ivory">
          Demo listing
        </span>
        <motion.div
          className="absolute inset-0 p-9"
          animate={detail ? { opacity: 0, scale: 0.88, y: -14 } : { opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE }}
        >
          <ProductArt kind={product.art} variant="a" accent={product.accent} className="drop-shadow-[0_16px_14px_rgba(23,23,23,0.2)]" />
        </motion.div>
        <motion.div
          data-testid="art-detail"
          className="absolute inset-0 p-9"
          initial={false}
          animate={detail ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 1.12, y: 16 }}
          transition={{ duration: 0.45, ease: EASE }}
        >
          <ProductArt kind={product.art} variant="b" accent={product.accent} className="drop-shadow-[0_16px_14px_rgba(23,23,23,0.2)]" />
        </motion.div>
        <button
          type="button"
          onClick={() => setAlt((v) => !v)}
          aria-pressed={alt}
          aria-label={`Switch view of ${product.name}`}
          className="absolute right-3 bottom-3 z-10 inline-flex size-11 items-center justify-center rounded-full bg-ivory/90 text-ink transition-colors hover:bg-ink hover:text-ivory"
        >
          <RotateCw className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 flex flex-1 flex-col gap-2">
        <p className="spec text-mute">{product.collection}</p>
        <h3 className="font-display text-xl leading-tight font-semibold tracking-tight">
          <Link
            href={`/collections/${product.collection.toLowerCase().replace(/ /g, "-")}`}
            className="after:absolute after:inset-0 after:content-['']"
          >
            {product.name}
          </Link>
        </h3>
        <ul className="spec flex flex-wrap gap-x-3 text-mute">
          {product.specs.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        <div className="mt-auto flex items-center justify-between gap-3 pt-3">
          <Price paise={product.pricePaise} className="text-lg" />
          <Button
            ref={addRef}
            variant="outline"
            size="sm"
            className="relative z-10"
            aria-label={`Add ${product.name} to cart`}
            onClick={() => {
              const r = addRef.current?.getBoundingClientRect();
              if (r) add({ name: product.name, art: product.art, tile: product.tile, accent: product.accent }, r);
            }}
          >
            <Plus aria-hidden="true" /> Add
          </Button>
        </div>
      </div>
    </motion.article>
  );
}
