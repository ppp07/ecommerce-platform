import { Logo } from "@/components/brand/logo";
import { HeaderActions } from "@/components/layout/header-actions";
import { MobileNav } from "@/components/layout/mobile-nav";
import { NavLinks } from "@/components/layout/nav-links";

export function SiteHeader() {
  return (
    <>
      <div className="bg-ink text-ivory">
        <p className="spec container-wide py-2 text-center">
          Demonstration catalogue. Listings are placeholders, not real inventory. Prices in ₹ INR.
        </p>
      </div>
      <header className="sticky top-0 z-40 border-b border-line bg-ivory">
        <div className="container-wide flex h-16 items-center justify-between gap-4">
          <Logo />
          <NavLinks />
          <div className="flex items-center gap-1">
            <HeaderActions />
            <MobileNav />
          </div>
        </div>
      </header>
    </>
  );
}
