"use client";

import { motion, useReducedMotion } from "motion/react";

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
  const reduce = useReducedMotion();
  return (
    <>
      {lines.map((line, i) => (
        <span key={line} className="-mb-[0.12em] block overflow-hidden pb-[0.12em]">
          {reduce ? (
            <span className="block">{line} </span>
          ) : (
            <motion.span
              className="block"
              initial={{ y: "112%" }}
              {...(mode === "load"
                ? { animate: { y: 0 } }
                : { whileInView: { y: 0 }, viewport: { once: true, margin: "0px 0px -12% 0px" } })}
              transition={{ duration: 0.95, delay: delay + i * stagger, ease: EASE }}
            >
              {line}{" "}
            </motion.span>
          )}
        </span>
      ))}
    </>
  );
}
