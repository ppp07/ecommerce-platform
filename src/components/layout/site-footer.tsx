import Link from "next/link";

import { FooterSignoff } from "@/components/layout/footer-signoff";
import { collections } from "@/lib/collections";

const linkClass = "inline-flex min-h-11 items-center underline-offset-4 hover:text-lime hover:underline";

export function SiteFooter() {
  return (
    <footer className="on-ink bg-ink text-ivory">
      <div className="container-wide pt-20 pb-8">
        <FooterSignoff />
        <div className="mt-14 grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
          <p className="max-w-sm text-ivory/75">A curated technology and lifestyle gadget store for India.</p>
          <nav aria-label="Collections">
            <h2 className="spec mb-3 text-ivory/70">Collections</h2>
            <ul>
              {collections.map((c) => (
                <li key={c.slug}>
                  <Link href={`/collections/${c.slug}`} className={linkClass}>
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Store">
            <h2 className="spec mb-3 text-ivory/70">Store</h2>
            <ul>
              <li>
                <Link href="/gadget-match" className={linkClass}>
                  Gadget Match
                </Link>
              </li>
              <li>
                <Link href="/cart" className={linkClass}>
                  Cart
                </Link>
              </li>
              <li>
                <Link href="/privacy" className={linkClass}>
                  Privacy
                </Link>
              </li>
            </ul>
          </nav>
        </div>
        <p className="spec mt-14 flex flex-wrap justify-between gap-2 text-ivory/70">
          <span>© 2026 APORIA. Name is provisional pending trademark and domain checks.</span>
          <span>Demonstration listings only. Not an authorised reseller of any brand.</span>
          <span>Product visuals are original procedural 3D renders of illustrative demo products.</span>
        </p>
      </div>
    </footer>
  );
}
