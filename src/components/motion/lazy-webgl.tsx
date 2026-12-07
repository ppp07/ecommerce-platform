"use client";

import dynamic from "next/dynamic";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { collections } from "@/lib/collections";
import { artDataUrl, type ArtKind } from "@/lib/art-svg";

// React Bits components are WebGL2/canvas heavy: client-only, loaded on demand, never blocking load.
const Waves = dynamic(() => import("@/vendor/react-bits/Waves"), { ssr: false });
const CircularGallery = dynamic(() => import("@/vendor/react-bits/CircularGallery"), { ssr: false });

/** Mounts children only once the element is near the viewport (and unmounts when far away). */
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
      {near && !reduce && (
        <Waves lineColor="#e7f044" accentColor="#e56a4c" backgroundColor="transparent" opacity={0.5} />
      )}
    </div>
  );
}

const galleryKinds: Record<string, ArtKind> = { audio: "headphones", "desk-setup": "keyboard", gaming: "handheld", photography: "camera", "everyday-tech": "powerbank" };

/** Collection circular gallery (React Bits "CircularGallery"); the "Five ways in" list is the accessible equivalent. */
export function CollectionGallery() {
  const reduce = useReducedMotion();
  const [ref, near] = useNearViewport<HTMLDivElement>();
  const items = collections.map((c) => ({
    image: artDataUrl(galleryKinds[c.slug] ?? "headphones", "a", c.accent, "ink", 512),
    text: c.name,
  }));
  return (
    <div ref={ref} aria-hidden="true" className="relative h-[26rem] w-full overflow-hidden rounded-(--radius-tile) bg-ink">
      {near && !reduce && <CircularGallery items={items} bend={2} showTitles />}
    </div>
  );
}
