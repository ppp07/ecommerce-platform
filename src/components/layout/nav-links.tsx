"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { useState } from "react";

import { primaryNav } from "@/lib/navigation";

/** Desktop navigation. A sand pill slides between links as you hover or focus them. */
export function NavLinks() {
  const pathname = usePathname();
  const [hot, setHot] = useState<string | null>(null);
  return (
    <nav aria-label="Primary" className="hidden items-center lg:flex" onPointerLeave={() => setHot(null)}>
      {primaryNav.map((item) => {
        const current = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={current ? "page" : undefined}
            onPointerEnter={() => setHot(item.href)}
            onFocus={() => setHot(item.href)}
            onBlur={() => setHot(null)}
            className="relative inline-flex min-h-11 items-center px-4 text-[0.9375rem] font-medium"
          >
            {hot === item.href && (
              <motion.span
                layoutId="nav-pill"
                data-testid="nav-pill"
                aria-hidden="true"
                className="absolute inset-0 -z-10 rounded-full bg-sand"
                transition={{ type: "spring", stiffness: 500, damping: 36 }}
              />
            )}
            {item.label}
            {current && <span aria-hidden="true" className="absolute right-4 bottom-1.5 left-4 h-0.5 rounded bg-coral" />}
          </Link>
        );
      })}
    </nav>
  );
}
