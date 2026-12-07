"use client";

import { motion, useInView, useReducedMotion } from "motion/react";
import { useRef } from "react";

export const EASE = [0.16, 1, 0.3, 1] as const;

/** Scroll reveal for below-the-fold content. Renders static under reduced motion. */
export function Reveal({
  children,
  delay = 0,
  y = 28,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      transition={{ duration: 0.8, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Headline lines that rise out of a mask, one after another (technique adapted from
 * Molten Ink's manifesto lines, reimplemented with Motion). Trailing spaces keep the
 * accessible text a normal sentence.
 */
export function MaskLines({
  lines,
  mode = "load",
  stagger = 0.1,
  delay = 0,
}: {
  lines: string[];
  mode?: "load" | "view";
  stagger?: number;
  delay?: number;
}) {
  return (
    <>
      {lines.map((line, i) => (
        <MaskLine key={line} line={line} mode={mode} delay={delay + i * stagger} />
      ))}
    </>
  );
}

function MaskLine({ line, mode, delay }: { line: string; mode: "load" | "view"; delay: number }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  // Observe the (static) mask wrapper, never the translated span: a clipped span can report
  // zero intersection and would never reveal.
  const seen = useInView(ref, { once: true, margin: "0px 0px -12% 0px" });
  const show = mode === "load" || seen;
  return (
    <span ref={ref} className="-mb-[0.12em] block overflow-hidden pb-[0.12em]">
      {reduce ? (
        <span className="block">{line} </span>
      ) : (
        <motion.span
          className="block"
          initial={{ y: "112%" }}
          animate={{ y: show ? 0 : "112%" }}
          transition={{ duration: 0.95, delay, ease: EASE }}
        >
          {line}{" "}
        </motion.span>
      )}
    </span>
  );
}
