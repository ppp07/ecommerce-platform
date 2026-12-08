"use client";

import Image from "next/image";
import Link from "next/link";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useRef } from "react";

import { EASE } from "@/components/motion/reveal";
import { Price } from "@/components/store/price";
import type { Product } from "@/modules/catalog/types";

/**
 * Hero product scene. No card: the transparent 3D render sits straight on the dark wave field,
 * lit by a lime key glow. Depth comes from pointer parallax (mouse/pen only), a very slow CSS
 * float (fine pointers, off under reduced motion) and the render's own reflection. All motion is
 * transform-only. Spec chips and the product link are normal-flow rows beneath the render.
 */
export function HeroStage({ product }: { product: Product }) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useRef<DOMRect | null>(null);
  const reduce = useReducedMotion();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 60, damping: 16, mass: 0.9 });
  const sy = useSpring(my, { stiffness: 60, damping: 16, mass: 0.9 });
  // Render layer moves and tilts a little; the glow behind it moves the opposite way (parallax).
  const x = useTransform(sx, (v) => v * 26);
  const y = useTransform(sy, (v) => v * 16);
  const rotY = useTransform(sx, (v) => v * 9);
  const rotX = useTransform(sy, (v) => v * -6);
  const gx = useTransform(sx, (v) => v * -34);
  const gy = useTransform(sy, (v) => v * -22);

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
    <div className="flex flex-col">
      <div
        ref={ref}
        data-testid="hero-stage"
        onPointerEnter={enter}
        onPointerMove={move}
        onPointerLeave={leave}
        className="relative mx-auto aspect-square w-full max-w-[34rem] lg:max-w-none [perspective:1200px]"
      >
        {/* Key-light glow (lime) behind the product */}
        <motion.div
          aria-hidden="true"
          className="absolute inset-[18%] rounded-full bg-lime/10 blur-3xl"
          style={{ x: gx, y: gy }}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 1.6, ease: EASE }}
        />
        <motion.div
          className="absolute inset-0"
          style={{ x, y, rotateX: rotX, rotateY: rotY }}
          initial={{ opacity: 0, y: 40, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 1.3, delay: 0.15, ease: EASE }}
        >
          <div className="float-slow relative h-full w-full">
            <Image
              src="/renders/hero-headphones.png"
              alt="Wireless over-ear headphones in matte charcoal with brushed aluminium sliders and a lime accent ring, 3D studio render"
              fill
              priority
              sizes="(min-width: 1024px) 46vw, 92vw"
              className="object-contain"
            />
          </div>
        </motion.div>
      </div>

      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <Link href={`/products/${product.slug}`} data-cursor="View" className="group min-w-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime">
          <span className="spec block text-ivory/70">{product.brand}</span>
          <span className="block font-display text-xl font-bold tracking-tight text-ivory sm:text-2xl">{product.name}</span>
          <span className="spec mt-1 inline-flex items-center gap-2 text-ivory">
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
    </div>
  );
}
