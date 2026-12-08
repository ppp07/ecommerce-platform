"use client";

import dynamic from "next/dynamic";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

// React Bits Waves is canvas/WebGL heavy: client-only, loaded on demand, never blocking load.
const Waves = dynamic(() => import("@/vendor/react-bits/Waves"), { ssr: false });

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

const COARSE = "(pointer: coarse)";
const subscribeCoarse = (cb: () => void) => {
  const m = window.matchMedia(COARSE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
const getCoarse = () => window.matchMedia(COARSE).matches;

/**
 * Flowing contour-wave field (React Bits "Waves") in APORIA tokens. One implementation, used behind
 * the hero and the Gadget Match band. Off under reduced motion; simplified on touch devices
 * (no pointer interaction, wider line spacing, 1x pixel ratio, slower).
 */
export function WavesBackdrop({ className = "" }: { className?: string }) {
  const reduce = useReducedMotion();
  const coarse = useSyncExternalStore(subscribeCoarse, getCoarse, () => false);
  const [ref, near] = useNearViewport<HTMLDivElement>();
  return (
    <div ref={ref} aria-hidden="true" className={`pointer-events-none absolute inset-0 ${className}`}>
      {near && !reduce && (
        <Waves
          lineColor="#e7f044"
          accentColor="#e56a4c"
          backgroundColor="transparent"
          opacity={0.42}
          mouseInteraction={!coarse}
          clickRipple={false}
          spacing={coarse ? 16 : 10}
          speed={coarse ? 0.6 : 1}
          dpr={coarse ? 1 : undefined}
        />
      )}
    </div>
  );
}
