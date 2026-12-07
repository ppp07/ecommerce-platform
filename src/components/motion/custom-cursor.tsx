"use client";

import { motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { useEffect, useState } from "react";

/**
 * Custom cursor layer. The NATIVE cursor stays visible and functional: this adds a trailing ring
 * (and a context label) on top. It exists only on fine-pointer, hover-capable devices and is
 * disabled for reduced-motion users. No WebGL; two spring-driven transforms.
 *
 * Context labels: put `data-cursor="Label"` on any element. Interactive elements (a, button,
 * summary, [role=button]) enlarge the ring. Idea inspired by Molten Ink's pointer-aware
 * interactions (MIT, © 2026 Kedhareswer Naidu); implemented from scratch.
 */
export function CustomCursor() {
  const reduce = useReducedMotion();
  const [enabled, setEnabled] = useState(false);
  const [label, setLabel] = useState<string | null>(null);
  const [active, setActive] = useState(false);
  const [down, setDown] = useState(false);
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const sx = useSpring(x, { stiffness: 420, damping: 36, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 420, damping: 36, mass: 0.4 });

  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const sync = () => setEnabled(mq.matches && !reduce);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [reduce]);

  useEffect(() => {
    if (!enabled) return;
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      x.set(e.clientX);
      y.set(e.clientY);
    };
    const over = (e: PointerEvent) => {
      const t = e.target as Element | null;
      const labelled = t?.closest?.("[data-cursor]");
      setLabel(labelled?.getAttribute("data-cursor") ?? null);
      setActive(!!t?.closest?.("a, button, summary, [role='button'], input, select, textarea, label"));
    };
    const down_ = () => setDown(true);
    const up = () => setDown(false);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerover", over, { passive: true });
    window.addEventListener("pointerdown", down_, { passive: true });
    window.addEventListener("pointerup", up, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerover", over);
      window.removeEventListener("pointerdown", down_);
      window.removeEventListener("pointerup", up);
    };
  }, [enabled, x, y]);

  if (!enabled) return null;
  const big = !!label;
  return (
    <motion.div aria-hidden="true" data-testid="custom-cursor" className="pointer-events-none fixed top-0 left-0 z-[100]" style={{ x: sx, y: sy }}>
      <motion.div
        className="-translate-x-1/2 -translate-y-1/2 flex items-center justify-center rounded-full border border-ink bg-lime/80 text-ink mix-blend-multiply"
        animate={{ width: big ? 76 : active ? 44 : 22, height: big ? 76 : active ? 44 : 22, scale: down ? 0.85 : 1, opacity: active || big ? 1 : 0.55 }}
        transition={{ type: "spring", stiffness: 400, damping: 30 }}
      >
        {label && <span className="spec text-[0.7rem] font-medium whitespace-nowrap">{label}</span>}
      </motion.div>
    </motion.div>
  );
}
