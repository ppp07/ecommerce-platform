"use client";

import { motion, useReducedMotion } from "motion/react";
import { ArrowUp } from "lucide-react";

import { EASE, MaskLines } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";

/** Editorial sign-off: the tagline rises line by line, then the wordmark letter by letter. */
export function FooterSignoff() {
  const reduce = useReducedMotion();
  const letters = "APORIA".split("");
  return (
    <div>
      <p className="display-lg max-w-[12ch] text-[clamp(2.75rem,9vw,8rem)]">
        <MaskLines lines={["Never stop", "questioning."]} mode="view" stagger={0.12} />
      </p>
      <div className="mt-14 flex items-end justify-between gap-6 border-t border-ivory/25 pt-6">
        <p aria-hidden="true" className="display-xl flex overflow-hidden pb-[0.08em] text-[clamp(4rem,24vw,23rem)] text-lime select-none">
          {letters.map((l, i) => (
            <motion.span
              key={i}
              className="inline-block"
              initial={reduce ? false : { y: "105%" }}
              whileInView={{ y: 0 }}
              viewport={{ once: true, margin: "0px 0px -5% 0px" }}
              transition={{ duration: 0.9, delay: i * 0.06, ease: EASE }}
            >
              {l}
            </motion.span>
          ))}
          <span className="mb-[0.18em] ml-[0.04em] inline-block size-[0.09em] self-end rounded-full bg-coral" />
        </p>
        <Button
          variant="inverse"
          size="icon"
          aria-label="Back to top"
          className="mb-3 shrink-0"
          onClick={() => window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" })}
        >
          <ArrowUp aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
