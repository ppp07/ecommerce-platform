"use client";

import { MotionConfig, motion } from "motion/react";

/**
 * The page's single orchestrated entrance. Transform-only (content is never
 * hidden before JS runs) and disabled for users who prefer reduced motion.
 */
export function HeroEntrance({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        className={className}
        initial={{ y: 28 }}
        animate={{ y: 0 }}
        transition={{ duration: 0.9, delay, ease: [0.16, 1, 0.3, 1] }}
      >
        {children}
      </motion.div>
    </MotionConfig>
  );
}
