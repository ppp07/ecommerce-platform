"use client";

import Link from "next/link";
import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { motion } from "motion/react";
import { Menu, X } from "lucide-react";

import { primaryNav, utilityNav } from "@/lib/navigation";

/** Full-screen menu on small screens. Focus is trapped and returned by Base UI. */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        className="inline-flex size-11 items-center justify-center rounded-full hover:bg-sand xl:hidden"
        aria-label="Open menu"
      >
        <Menu className="size-6" aria-hidden="true" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Popup className="on-ink fixed inset-0 z-50 flex flex-col overflow-y-auto overscroll-contain bg-ink p-4 text-ivory outline-none">
          <div className="flex items-center justify-between">
            <Dialog.Title className="font-display text-2xl font-extrabold tracking-tight">
              APORIA
            </Dialog.Title>
            <Dialog.Close
              className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white/10"
              aria-label="Close menu"
            >
              <X className="size-6" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">Site navigation</Dialog.Description>
          <nav aria-label="Mobile" className="mt-10 flex flex-1 flex-col">
            {[...primaryNav, ...utilityNav].map((item, i) => (
              <motion.div
                key={item.href}
                initial={{ y: 28, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.5, delay: 0.08 + i * 0.06, ease: [0.16, 1, 0.3, 1] }}
                className="border-b border-white/15"
              >
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block py-3 font-display text-3xl font-bold tracking-tight hover:text-lime"
                >
                  {item.label}
                </Link>
              </motion.div>
            ))}
          </nav>
          <p className="spec pb-2 text-ivory/70">Never stop questioning the ordinary.</p>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
