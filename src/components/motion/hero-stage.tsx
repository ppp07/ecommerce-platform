"use client";

import Image from "next/image";
import Link from "next/link";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useRef } from "react";

import { EASE } from "@/components/motion/reveal";
import { Price } from "@/components/store/price";
import type { Product } from "@/modules/catalog/types";

/**
 * Hero product scene: ONE photographic panel, no decorative floating tiles.
 * The photo drifts a few pixels with the pointer (mouse/pen only; transform-only, no layout),
 * the spec chips and product link live in normal flow inside the panel (flex rows, not
 * absolutely positioned), so nothing can collide or clip at any width.
 */
export function HeroStage({ product }: { product: Product }) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useRef<DOMRect | null>(null);
  const reduce = useReducedMotion();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 70, damping: 18, mass: 0.8 });
  const sy = useSpring(my, { stiffness: 70, damping: 18, mass: 0.8 });
  const x = useTransform(sx, (v) => v * -18);
  const y = useTransform(sy, (v) => v * -12);
  const photo = product.images?.[0];

  const enter = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" || reduce) return;
    box.current = ref.current?.getBoundingClientRect() ?? null; // read once, not per move
  };
  const move = (e: React.PointerEvent) => {
    const r = box.current;
    if (!r || e.pointerType === "touch" || reduce) return;
    mx.set((e.clientX - r.left) / r.width - 0.5);
    my.set((e.clientY - r.top) / r.height - 0.5);
  };
  const leave = () => {
    box.current = null;
    mx.set(0);
    my.set(0);
  };

  return (
    <div
      ref={ref}
      data-testid="hero-stage"
      onPointerEnter={enter}
      onPointerMove={move}
      onPointerLeave={leave}
      className="on-ink relative isolate flex w-full flex-col overflow-hidden rounded-(--radius-tile) bg-ink text-ivory lg:h-[min(36rem,calc(100svh-13rem))] lg:min-h-[30rem] lg:justify-end"
    >
      {/* Photo: its own frame on small screens (product never covered); full-bleed behind the info row on desktop. */}
      <div className="relative aspect-[5/4] overflow-hidden sm:aspect-[16/10] lg:absolute lg:inset-0 lg:aspect-auto">
        {photo?.src && (
          <motion.div className="absolute -inset-4" style={{ x, y }} initial={{ scale: 1.1 }} animate={{ scale: 1.02 }} transition={{ duration: 1.6, ease: EASE }}>
            <Image src={photo.src} alt={photo.alt} fill priority sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover object-center" />
          </motion.div>
        )}
      </div>
      {/* Legibility scrim for the info row (desktop overlay only). */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-2/5 bg-gradient-to-t from-ink/90 to-transparent lg:block" />

      <div className="relative flex flex-wrap items-end justify-between gap-x-6 gap-y-3 p-4 sm:p-6">
        <Link href={`/products/${product.slug}`} data-cursor="View" className="group min-w-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime">
          <span className="spec block text-ivory/75">{product.brand}</span>
          <span className="block font-display text-xl font-bold tracking-tight sm:text-2xl">{product.name}</span>
          <span className="spec mt-1 inline-flex items-center gap-2">
            <Price paise={product.pricePaise} />
            <span className="underline-offset-4 group-hover:underline">View listing</span>
          </span>
        </Link>
        <ul aria-label="Highlights" className="flex flex-wrap gap-2">
          {product.highlights.map((h) => (
            <li key={h} className="spec rounded-full bg-lime px-3 py-1.5 text-ink">{h}</li>
          ))}
        </ul>
      </div>
      <p className="spec absolute top-3 left-3 rounded-full bg-ink/70 px-2.5 py-1 text-ivory/90 backdrop-blur-sm sm:top-4 sm:left-4">Stand-in studio photo</p>
    </div>
  );
}
