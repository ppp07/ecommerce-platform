"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Search, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { collections } from "@/lib/collections";

/** Search opens a dialog with a real GET form to /search (works without JS). */
export function SearchDialog() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="inline-flex size-11 items-center justify-center rounded-full hover:bg-sand" aria-label="Search products" data-cursor="Search">
        <Search className="size-5" aria-hidden="true" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[60] bg-ink/50 transition-opacity duration-300 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed top-0 left-0 z-[61] w-full overscroll-contain bg-ivory p-4 shadow-xl outline-none transition-transform duration-300 ease-(--ease-out-expo) data-[ending-style]:-translate-y-full data-[starting-style]:-translate-y-full sm:p-8">
          <div className="container-wide">
            <div className="flex items-center justify-between">
              <Dialog.Title className="font-display text-2xl font-bold tracking-tight">Search</Dialog.Title>
              <Dialog.Close className="inline-flex size-11 items-center justify-center rounded-full hover:bg-sand" aria-label="Close search">
                <X className="size-6" aria-hidden="true" />
              </Dialog.Close>
            </div>
            <Dialog.Description className="sr-only">Search the demo catalogue by product, brand or feature.</Dialog.Description>
            <form action="/search" method="get" role="search" className="mt-4 flex gap-2">
              <label htmlFor="site-search" className="sr-only">Search products</label>
              <input id="site-search" name="q" type="search" autoComplete="off" required placeholder="Try “keyboard”, “Halden” or “wireless”…" className="min-h-14 flex-1 rounded-full border border-ink bg-transparent px-6 text-lg outline-offset-4 placeholder:text-mute" />
              <button type="submit" className="inline-flex min-h-14 items-center rounded-full bg-ink px-8 font-medium text-ivory hover:bg-[#2c2c2c]">Search</button>
            </form>
            <ul className="mt-5 flex flex-wrap gap-2" aria-label="Browse collections">
              {collections.map((c) => (
                <li key={c.slug}>
                  <Link href={`/collections/${c.slug}`} onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center rounded-full border border-line px-4 hover:bg-sand">{c.name}</Link>
                </li>
              ))}
            </ul>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
