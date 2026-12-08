"use client";

import Image from "next/image";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useRef } from "react";

import { Price } from "@/components/store/price";
import { STUDIO_BG, productRenderSrc, renderSrc, hasProductRender } from "@/lib/renders";
import type { Product } from "@/modules/catalog/types";

/**
 * Product carousel built on native scroll-snap (touch, trackpad and keyboard just work) with
 * Motion for the focus effect and a mouse drag-to-scroll. Each product appears exactly once, the
 * name sits BELOW its tile (so labels can never collide), and tiles share one size.
 * Replaces the React Bits CircularGallery, whose looped, label-in-canvas design could not
 * guarantee any of that.
 */
export function ProductCarousel({ products, label }: { products: Product[]; label: string }) {
  const track = useRef<HTMLUListElement>(null);
  const drag = useRef({ down: false, x: 0, left: 0, moved: false });

  const step = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    const card = el.querySelector("li");
    el.scrollBy({ left: dir * ((card?.clientWidth ?? 280) + 16), behavior: "smooth" });
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-4">
        <p className="spec text-ivory/70">{label}</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => step(-1)} aria-label="Previous products" className="inline-flex size-11 items-center justify-center rounded-full border border-ivory/40 text-ivory transition-colors hover:bg-ivory hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime">
            <ArrowLeft className="size-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => step(1)} aria-label="Next products" className="inline-flex size-11 items-center justify-center rounded-full border border-ivory/40 text-ivory transition-colors hover:bg-ivory hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime">
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <ul
        ref={track}
        aria-label={label}
        className="-mx-4 flex scroll-px-4 snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 sm:scroll-px-0 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") return;
          drag.current = { down: true, x: e.clientX, left: track.current!.scrollLeft, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d.down) return;
          const dx = e.clientX - d.x;
          if (Math.abs(dx) > 4) d.moved = true;
          if (d.moved) { track.current!.style.scrollSnapType = "none"; track.current!.scrollLeft = d.left - dx; }
        }}
        onPointerUp={() => { drag.current.down = false; if (track.current) track.current.style.scrollSnapType = ""; }}
        onPointerLeave={() => { drag.current.down = false; if (track.current) track.current.style.scrollSnapType = ""; }}
        onClickCapture={(e) => { if (drag.current.moved) { e.preventDefault(); e.stopPropagation(); drag.current.moved = false; } }}
      >
        {products.map((p) => (
          <motion.li
            key={p.id}
            className="w-[min(70vw,17rem)] shrink-0 snap-start"
            initial={{ scale: 0.95 }}
            whileInView={{ scale: 1 }}
            viewport={{ root: track, amount: 0.7 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          >
            <Link href={`/products/${p.slug}`} draggable={false} data-cursor="View" className="group block rounded-(--radius-tile) focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime">
              <span className="relative block aspect-[4/5] overflow-hidden rounded-(--radius-tile) ring-1 ring-ivory/15" style={{ background: STUDIO_BG }}>
                <Image src={hasProductRender(p.slug) ? productRenderSrc(p.slug, 0) : renderSrc(p.art.kind, 0)} alt={`3D render of ${p.name}`} fill sizes="272px" draggable={false} className="object-contain transition-transform duration-500 ease-out group-hover:scale-[1.04]" />
              </span>
              <span className="spec mt-3 block text-ivory/70">{p.brand}</span>
              <span className="block font-display text-lg font-bold leading-tight text-ivory">{p.name}</span>
              <span className="spec mt-1 block text-ivory"><Price paise={p.pricePaise} /></span>
            </Link>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}
