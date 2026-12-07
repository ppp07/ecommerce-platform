import Link from "next/link";
import { ShoppingBag } from "lucide-react";

import { Logo } from "@/components/brand/logo";
import { MobileNav } from "@/components/layout/mobile-nav";
import { primaryNav } from "@/lib/navigation";

export function SiteHeader() {
  return (
    <>
      <div className="bg-ink text-ivory">
        <p className="spec container-wide py-2 text-center">
          Demonstration catalogue. Listings are placeholders, not real inventory. Prices in ₹ INR.
        </p>
      </div>
      <header className="sticky top-0 z-40 border-b border-line bg-ivory/90 backdrop-blur supports-[backdrop-filter]:bg-ivory/80">
        <div className="container-wide flex h-16 items-center justify-between gap-6">
          <Logo />
          <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
            {primaryNav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex min-h-11 items-center rounded-full px-4 text-[0.9375rem] font-medium transition-colors hover:bg-sand"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <Link
              href="/cart"
              className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 hover:bg-sand"
              aria-label="Cart, 0 items"
            >
              <ShoppingBag className="size-5" aria-hidden="true" />
              <span className="spec tnum">0</span>
            </Link>
            <MobileNav />
          </div>
        </div>
      </header>
    </>
  );
}
