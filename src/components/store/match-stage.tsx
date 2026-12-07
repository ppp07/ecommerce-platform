"use client";

import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";

import { EASE } from "@/components/motion/reveal";
import Image from "next/image";
import { cn } from "@/lib/utils";

const requirements = ["Budget ₹5,000 to ₹15,000", "Desk setup", "Wireless", "Quiet to type on", "Under 500 g"];

const fan: { src: string; tile: string; x: number; rot: number }[] = [
  { src: "/photography/keyboard-macro.jpg", tile: "#1c1c1c", x: -34, rot: -8 },
  { src: "/photography/headphones-studio.jpg", tile: "#1c1c1c", x: 0, rot: 0 },
  { src: "/photography/desk-lamp-render.jpg", tile: "#c9b500", x: 34, rot: 8 },
];

/**
 * Visual preview of Gadget Match. The chips are interactive for feel only: nothing is
 * ranked or recommended here. The real matching engine ships with the catalogue.
 */
export function MatchStage() {
  const reduce = useReducedMotion();
  const [on, setOn] = useState<string[]>(requirements.slice(0, 3));
  const toggle = (r: string) => setOn((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]));

  return (
    <div>
      <ul className="flex flex-wrap gap-3" aria-label="Example requirements">
        {requirements.map((r, i) => {
          const pressed = on.includes(r);
          return (
            <motion.li
              key={r}
              initial={reduce ? false : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "0px 0px -10% 0px" }}
              transition={{ duration: 0.6, delay: i * 0.07, ease: EASE }}
            >
              <motion.button
                type="button"
                aria-pressed={pressed}
                onClick={() => toggle(r)}
                whileTap={{ scale: 0.95 }}
                className={cn(
                  "min-h-11 rounded-full border px-5 py-2 font-display text-lg font-semibold transition-colors duration-200",
                  pressed ? "border-lime bg-lime text-ink" : "border-ivory/40 text-ivory hover:border-ivory",
                )}
              >
                {r}
              </motion.button>
            </motion.li>
          );
        })}
      </ul>

      <p className="spec mt-6 text-ivory/70" aria-live="polite">
        {on.length} {on.length === 1 ? "requirement" : "requirements"} selected · illustrative preview, nothing is
        ranked yet
      </p>

      <motion.ul
        aria-label="Example matches"
        className="relative mx-auto mt-8 h-64 max-w-md sm:h-72"
        initial="stack"
        whileInView="fan"
        whileHover="spread"
        viewport={{ once: true, margin: "0px 0px -15% 0px" }}
      >
        {fan.map((f, i) => (
          <motion.li
            key={f.src}
            className="absolute top-0 left-1/2 w-[46%] -translate-x-1/2"
            style={{ zIndex: i === 1 ? 3 : 2 }}
            variants={{
              stack: reduce ? { x: f.x * 3, rotate: f.rot } : { x: 0, rotate: 0, y: 30 },
              fan: { x: f.x * 3, rotate: f.rot, y: i === 1 ? -6 : 8 },
              spread: { x: f.x * 4.2, rotate: f.rot * 1.3, y: i === 1 ? -14 : 4 },
            }}
            transition={{ type: "spring", stiffness: 140, damping: 16, delay: reduce ? 0 : i * 0.08 }}
          >
            <div className="relative aspect-[4/5] overflow-hidden rounded-(--radius-tile) shadow-xl ring-1 ring-ivory/20" style={{ background: f.tile }}>
              <Image src={f.src} alt="" fill sizes="(min-width: 640px) 200px, 40vw" className="object-cover" />
            </div>
          </motion.li>
        ))}
      </motion.ul>
    </div>
  );
}
