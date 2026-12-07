"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { EASE } from "@/components/motion/reveal";
import { ProductVisual } from "@/components/store/product-visual";
import { cn } from "@/lib/utils";
import type { Product } from "@/modules/catalog/types";
import { productBg } from "@/lib/renders";

/** Large view with thumbnail switcher. Views cross-fade; the active thumbnail is a pressed button. */
export function ProductGallery({ product }: { product: Product }) {
  const [view, setView] = useState<0 | 1>(0);
  return (
    <div>
      <div className="relative aspect-square overflow-hidden rounded-(--radius-tile)" style={{ background: productBg(product) }}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={view}
            className="absolute inset-0 p-[10%]"
            initial={{ opacity: 0, scale: 1.06 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.35, ease: EASE }}
          >
            <div className="relative h-full w-full drop-shadow-[0_24px_20px_rgba(23,23,23,0.22)]">
              <ProductVisual product={product} view={view} priority sizes="(min-width: 1024px) 50vw, 100vw" />
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="mt-3 flex gap-2" role="group" aria-label="Product views">
        {([0, 1] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            aria-label={v === 0 ? "Front view" : "Detail view"}
            onClick={() => setView(v)}
            className={cn("relative size-20 rounded-(--radius-card) p-2 transition-opacity", view === v ? "ring-2 ring-ink" : "opacity-70 hover:opacity-100")}
            style={{ background: productBg(product) }}
          >
            <ProductVisual product={product} view={v} sizes="80px" />
          </button>
        ))}
      </div>
      <p className="spec mt-3 text-mute">Procedural 3D render for a demonstration listing; not a photograph of a real product.</p>
    </div>
  );
}
