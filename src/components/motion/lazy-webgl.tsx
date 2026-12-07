"use client";

import dynamic from "next/dynamic";
import { useReducedMotion } from "motion/react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

// React Bits components are WebGL2/canvas heavy: client-only, loaded on demand, never blocking load.
const Waves = dynamic(() => import("@/vendor/react-bits/Waves"), { ssr: false });
const CircularGallery = dynamic(() => import("@/vendor/react-bits/CircularGallery"), { ssr: false });

/** True only while the element is near the viewport (mounts WebGL late, frees it when far away). */
function useNearViewport<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, near] as const;
}

/** Decorative line-wave background (React Bits "Waves"), token colours, off under reduced motion. */
export function WavesBackdrop() {
  const reduce = useReducedMotion();
  const [ref, near] = useNearViewport<HTMLDivElement>();
  return (
    <div ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-60">
      {near && !reduce && <Waves lineColor="#e7f044" accentColor="#e56a4c" backgroundColor="transparent" opacity={0.45} />}
    </div>
  );
}

export type GalleryPhoto = { image: string; text: string };

/** React Bits "CircularGallery" over real photographs. Decorative: the product links beside it are the accessible path. */
export function PhotoGallery({ items }: { items: GalleryPhoto[] }) {
  const reduce = useReducedMotion();
  const [ref, near] = useNearViewport<HTMLDivElement>();
  return (
    <div ref={ref} aria-hidden="true" className="relative h-[22rem] w-full overflow-hidden rounded-(--radius-tile) bg-ink/60 ring-1 ring-ivory/15">
      {near && !reduce ? (
        <CircularGallery items={items} bend={2} showTitles />
      ) : (
        // Static fallback: reduced motion, offscreen, or no WebGL. Same photographs, no motion.
        <ul className="grid h-full grid-cols-3 gap-3 p-3">
          {items.map((it) => (
            <li key={it.image} className="relative overflow-hidden rounded-(--radius-tile)">
              <Image src={it.image} alt="" fill sizes="30vw" className="object-cover" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
