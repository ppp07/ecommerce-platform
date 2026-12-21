"use client";

import { MotionConfig } from "motion/react";

import { CartFeedbackProvider } from "@/components/store/cart-feedback";

/**
 * Global motion policy: transform/layout animation is disabled for users who prefer reduced motion.
 * `nonce` is this request's Content-Security-Policy nonce: Motion injects a <style> element (AnimatePresence popLayout)
 * and the browser refuses it unless it carries the nonce (Day 40; found by the CSP browser tests).
 */
export function Providers({ children, nonce }: { children: React.ReactNode; nonce?: string }) {
  return (
    <MotionConfig reducedMotion="user" nonce={nonce}>
      <CartFeedbackProvider>{children}</CartFeedbackProvider>
    </MotionConfig>
  );
}
