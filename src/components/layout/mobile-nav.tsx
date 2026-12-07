"use client";

import Link from "next/link";
import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Menu, X } from "lucide-react";

import { primaryNav } from "@/lib/navigation";

/** Full-screen menu on small screens. Focus is trapped and returned by Base UI. */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        className="inline-flex size-11 items-center justify-center rounded-full hover:bg-sand lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="size-6" aria-hidden="true" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Popup className="on-ink fixed inset-0 z-50 flex flex-col overscroll-contain bg-ink p-4 text-ivory outline-none">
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
            {primaryNav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="border-b border-white/15 py-4 font-display text-4xl font-bold tracking-tight hover:text-lime"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <p className="spec pb-2 text-ivory/70">Never stop questioning the ordinary.</p>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
