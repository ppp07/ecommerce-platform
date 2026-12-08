"use client";

import Link from "next/link";
import { animate, motion, useInView, useMotionTemplate, useMotionValue } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRight } from "lucide-react";

import { EASE } from "@/components/motion/reveal";
import Image from "next/image";
import { STUDIO_BG, renderSrc } from "@/lib/renders";
import type { Collection } from "@/lib/collections";

const HOVER_NONE = "(hover: none)";
const subscribeHoverNone = (cb: () => void) => {
  const m = window.matchMedia(HOVER_NONE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
const getHoverNone = () => window.matchMedia(HOVER_NONE).matches;

/**
 * Collection row with a colour reveal. The tile colour opens as a circle from the point
 * where the pointer entered and closes toward where it left. Same idea as Molten Ink's
 * work-grid blob reveal, but a 2D clip-path instead of WebGL.
 *  - mouse: pointer enter/leave
 *  - keyboard: focus/blur
 *  - touch: row opens while it is centred in the viewport (no hover on touch)
 */
export function CollectionRow({ collection: c }: { collection: Collection }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const x = useMotionValue(50);
  const y = useMotionValue(50);
  const r = useMotionValue(0);
  const clip = useMotionTemplate`circle(${r}% at ${x}% ${y}%)`;
  const [engaged, setEngaged] = useState(false); // mouse hover or keyboard focus
  const coarse = useSyncExternalStore(subscribeHoverNone, getHoverNone, () => false);
  const centred = useInView(ref, { margin: "-47% 0px -47% 0px" });
  const open = engaged || (coarse && centred);

  useEffect(() => {
    const controls = animate(r, open ? 150 : 0, { duration: open ? 0.7 : 0.5, ease: EASE });
    return () => controls.stop();
  }, [open, r]);

  const engage = (next: boolean, at?: { px: number; py: number }) => {
    if (at) {
      x.set(at.px);
      y.set(at.py);
    }
    setEngaged(next);
  };
  const pos = (e: React.PointerEvent) => {
    const b = ref.current!.getBoundingClientRect();
    return { px: ((e.clientX - b.left) / b.width) * 100, py: ((e.clientY - b.top) / b.height) * 100 };
  };

  return (
    <Link
      ref={ref}
      href={`/collections/${c.slug}`}
      onPointerEnter={(e) => e.pointerType !== "touch" && engage(true, pos(e))}
      onPointerLeave={(e) => e.pointerType !== "touch" && engage(false, pos(e))}
      onFocus={() => engage(true, { px: 50, py: 50 })}
      onBlur={() => engage(false)}
      className="relative flex min-h-28 items-center justify-between gap-6 overflow-hidden py-5 sm:min-h-32"
    >
      <motion.span
        aria-hidden="true"
        data-testid="collection-reveal"
        className="absolute inset-0 -z-10"
        style={{ background: c.tile, clipPath: clip }}
      />
      <span className="px-1 sm:px-4">
        <span className="display-md block sm:text-[clamp(2rem,4.4vw,3.75rem)]">{c.name}</span>
        <span className="spec mt-1 block max-w-[28ch] text-ink/70 md:hidden">{c.items.slice(0, 2).join(", ")}</span>
      </span>
      <span className="spec hidden flex-1 text-ink/70 md:block">{c.items.join(", ")}</span>
      <motion.span
        aria-hidden="true"
        className="block size-20 shrink-0 sm:size-28"
        animate={open ? { y: -6, scale: 1.12, rotate: -4 } : { y: 0, scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 18 }}
      >
        <span className="relative block size-full overflow-hidden rounded-2xl" style={{ background: STUDIO_BG }}>
          <Image src={renderSrc(c.art, 0)} alt="" fill sizes="112px" className="scale-[1.15] object-contain" />
        </span>
      </motion.span>
      <motion.span
        aria-hidden="true"
        className="mr-2 shrink-0 sm:mr-4"
        animate={open ? { x: 3, y: -3 } : { x: 0, y: 0 }}
        transition={{ duration: 0.3, ease: EASE }}
      >
        <ArrowUpRight className="size-7" />
      </motion.span>
    </Link>
  );
}
