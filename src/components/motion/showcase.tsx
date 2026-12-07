"use client";

import Link from "next/link";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";

import { MaskLines } from "@/components/motion/reveal";
import Image from "next/image";
import { STUDIO_BG, renderSrc } from "@/lib/renders";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Editorial showcase. A pinned panel grows from an inset card to full bleed as you scroll
 * (idea adapted from Molten Ink's showreel; MIT, © 2026 Kedhareswer Naidu; re-implemented
 * with Motion's useScroll, not the template's rAF + getBoundingClientRect loop).
 *
 * Not scroll-hijacking: scrolling is native, the pin is CSS `position: sticky`, and all
 * content is real, focusable DOM. Under reduced motion it is a static, full-size panel.
 */
export function Showcase() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start start", "end end"] });

  const clip = useTransform(p, [0, 0.5], ["inset(20% 7% 12% 7% round 32px)", "inset(0% 0% 0% 0% round 0px)"]);
  const textY = useTransform(p, [0.1, 0.5], [40, 0]);
  const textO = useTransform(p, [0.1, 0.42], [0, 1]);
  // Tiles fly in from the right at different speeds and settle into a row.
  const art1x = useTransform(p, [0, 0.75], ["70%", "0%"]);
  const art2x = useTransform(p, [0, 0.75], ["130%", "0%"]);
  const art3x = useTransform(p, [0, 0.75], ["200%", "0%"]);

  if (reduce) {
    return (
      <section aria-labelledby="showcase-title" className="on-ink bg-ink py-20 text-ivory">
        <div className="container-wide grid items-center gap-10 lg:grid-cols-2">
          <ShowcaseCopy staticMode />
          <div className="grid grid-cols-3 gap-3">
            <ArtTile kind="handheld" bg="#c9d8e8" accent="#e56a4c" />
            <ArtTile kind="keyboard" bg="#e56a4c" accent="#e7f044" />
            <ArtTile kind="camera" bg="#f0c9a8" accent="#e7f044" variant="b" />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section ref={ref} aria-labelledby="showcase-title" className="relative h-[230svh] bg-ivory">
      <div className="sticky top-0 flex h-svh items-center justify-center overflow-hidden">
        <motion.div
          data-testid="showcase-panel"
          className="on-ink relative h-full w-full overflow-hidden bg-ink text-ivory"
          style={{ clipPath: clip, willChange: "clip-path" }}
        >
          <div className="container-wide relative z-10 flex h-full flex-col justify-start pt-[16svh] md:justify-center md:pt-0">
            <motion.div style={{ y: textY, opacity: textO }} className="md:max-w-[42%]">
              <ShowcaseCopy />
            </motion.div>
          </div>
          <motion.div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-[5svh] flex items-end gap-3 px-[4vw] md:inset-y-0 md:right-0 md:left-[46%] md:items-center md:gap-4 md:px-0"
          >
            <motion.div style={{ x: art1x }} className="w-[46vw] shrink-0 md:w-[15vw]">
              <ArtTile kind="handheld" bg="#c9d8e8" accent="#e56a4c" />
            </motion.div>
            <motion.div style={{ x: art2x }} className="w-[40vw] shrink-0 md:w-[15vw]">
              <ArtTile kind="keyboard" bg="#e56a4c" accent="#e7f044" />
            </motion.div>
            <motion.div style={{ x: art3x }} className="w-[36vw] shrink-0 md:w-[15vw]">
              <ArtTile kind="camera" bg="#f0c9a8" accent="#e7f044" variant="b" />
            </motion.div>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}

function ShowcaseCopy({ staticMode = false }: { staticMode?: boolean }) {
  return (
    <>
      <h2 id="showcase-title" className="display-lg text-display-lg max-w-[14ch] text-ivory">
        {staticMode ? "Objects that earn a second look." : <MaskLines lines={["Objects that", "earn a second", "look."]} mode="view" />}
      </h2>
      <p className="mt-5 max-w-md text-lg text-ivory/80">
        We pick gadgets for how they feel to use, not how long their spec sheet is.
      </p>
      <Link href="/collections/desk-setup" className={cn(buttonVariants({ variant: "accent", size: "lg" }), "mt-7")}>
        Explore Desk setup
      </Link>
    </>
  );
}

function ArtTile({ kind, variant = "a" }: { kind: "handheld" | "keyboard" | "camera"; bg?: string; accent?: string; variant?: "a" | "b" }) {
  return (
    <div className="relative aspect-square overflow-hidden rounded-(--radius-tile)" style={{ background: STUDIO_BG }}>
      <Image src={renderSrc(kind, variant === "a" ? 0 : 1)} alt="" fill sizes="(min-width: 768px) 15vw, 46vw" className="object-contain" />
    </div>
  );
}
