"use client";

import { MotionConfig } from "motion/react";

import { CartFeedbackProvider } from "@/components/store/cart-feedback";

/** Global motion policy: transform/layout animation is disabled for users who prefer reduced motion. */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <CartFeedbackProvider>{children}</CartFeedbackProvider>
    </MotionConfig>
  );
}
