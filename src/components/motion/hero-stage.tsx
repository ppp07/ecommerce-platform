"use client";

import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useRef } from "react";

import { EASE } from "@/components/motion/reveal";
import { ProductArt } from "@/components/store/product-art";

/**
 * Hero product composition. Layers sit at different depths and drift with the
 * pointer (mouse/pen only; touch devices get the entrance, not drift).
 * Transform-only: nothing here causes layout.
 */
export function HeroStage() {
  const stageRef = useRef<HTMLDivElement>(null);
  const rect = useRef<DOMRect | null>(null);
  const reduce = useReducedMotion();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 80, damping: 16, mass: 0.7 });
  const sy = useSpring(my, { stiffness: 80, damping: 16, mass: 0.7 });

  const enter = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" || reduce) return;
    rect.current = stageRef.current?.getBoundingClientRect() ?? null; // read once, not per move
  };
  const move = (e: React.PointerEvent) => {
    const r = rect.current;
    if (!r || e.pointerType === "touch" || reduce) return;
    mx.set((e.clientX - r.left) / r.width - 0.5);
    my.set((e.clientY - r.top) / r.height - 0.5);
  };
  const leave = () => {
    rect.current = null;
    mx.set(0);
    my.set(0);
  };

  return (
    <div
      ref={stageRef}
      data-testid="hero-stage"
      onPointerEnter={enter}
      onPointerMove={move}
      onPointerLeave={leave}
      className="relative mx-auto aspect-[5/6] w-full max-w-[34rem] lg:max-w-none"
    >
      {/* Deliberate mosaic, no overlaps: a lime field on top (headphones break its top edge),
          two equal tiles below sharing the same gutters. */}
      <motion.div
        aria-hidden="true"
        className="absolute inset-x-0 top-[10%] bottom-[44%] rounded-(--radius-tile) bg-lime"
        initial={{ scaleY: 0.82, originY: 1 }}
        animate={{ scaleY: 1 }}
        transition={{ duration: 1, ease: EASE }}
      />
      <Layer sx={sx} sy={sy} depth={30} delay={0.25} className="absolute inset-x-[16%] top-0 bottom-[42%]">
        <ProductArt kind="headphones" variant="a" accent="#e56a4c" className="h-full w-full drop-shadow-[0_22px_18px_rgba(23,23,23,0.22)]" />
      </Layer>
      <Layer sx={sx} sy={sy} depth={14} delay={0.4} className="absolute bottom-0 left-0 h-[39%] w-[48.5%]">
        <div className="h-full rounded-(--radius-tile) bg-coral p-[6%]">
          <ProductArt kind="keyboard" variant="a" accent="#e7f044" className="h-full w-full" />
        </div>
      </Layer>
      <Layer sx={sx} sy={sy} depth={14} delay={0.52} className="absolute right-0 bottom-0 h-[39%] w-[48.5%]">
        <div className="h-full rounded-(--radius-tile) bg-sand p-[6%]">
          <ProductArt kind="camera" variant="a" accent="#e56a4c" className="h-full w-full" />
        </div>
      </Layer>
      <Layer sx={sx} sy={sy} depth={40} delay={0.7} className="absolute right-[4%] bottom-[48%]">
        <span className="spec inline-block rounded-full bg-ink px-3 py-1.5 text-ivory">40 mm drivers · ₹8,999</span>
      </Layer>
    </div>
  );
}

function Layer({
  sx,
  sy,
  depth,
  delay,
  className,
  children,
}: {
  sx: ReturnType<typeof useSpring>;
  sy: ReturnType<typeof useSpring>;
  depth: number;
  delay: number;
  className?: string;
  children: React.ReactNode;
}) {
  const x = useTransform(sx, (v) => v * depth);
  const y = useTransform(sy, (v) => v * depth);
  return (
    <motion.div
      className={className}
      initial={{ y: 56, scale: 0.9 }}
      animate={{ y: 0, scale: 1 }}
      transition={{ duration: 1, delay, ease: EASE }}
    >
      <motion.div style={{ x, y }} className="h-full w-full">
        {children}
      </motion.div>
    </motion.div>
  );
}
