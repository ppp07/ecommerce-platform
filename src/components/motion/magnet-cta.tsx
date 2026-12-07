"use client";

import { useReducedMotion } from "motion/react";

import Magnet from "@/vendor/react-bits/Magnet";

/** React Bits "Magnet" around a primary CTA. Pointer-only; disabled under reduced motion. */
export function MagnetCta({ children, className }: { children: React.ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <Magnet disabled={!!reduce} magnetStrength={4} maxOffset={10} padding={40} wrapperClassName={className}>
      {children}
    </Magnet>
  );
}
