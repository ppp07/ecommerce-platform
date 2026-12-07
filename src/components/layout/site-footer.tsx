import Link from "next/link";

import { collections } from "@/lib/collections";

export function SiteFooter() {
  return (
    <footer className="on-ink mt-24 bg-ink text-ivory">
      <div className="container-wide pt-16 pb-8">
        <div className="grid gap-12 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <p className="display-md max-w-sm">Never stop questioning the ordinary.</p>
            <p className="mt-4 max-w-sm text-ivory/75">
              A curated technology and lifestyle gadget store for India.
            </p>
          </div>
          <nav aria-label="Collections">
            <h2 className="spec mb-4 text-ivory/70">Collections</h2>
            <ul className="space-y-1">
              {collections.map((c) => (
                <li key={c.slug}>
                  <Link
                    href={`/collections/${c.slug}`}
                    className="inline-flex min-h-11 items-center underline-offset-4 hover:text-lime hover:underline"
                  >
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Store">
            <h2 className="spec mb-4 text-ivory/70">Store</h2>
            <ul className="space-y-1">
              <li>
                <Link href="/gadget-match" className="inline-flex min-h-11 items-center underline-offset-4 hover:text-lime hover:underline">
                  Gadget Match
                </Link>
              </li>
              <li>
                <Link href="/cart" className="inline-flex min-h-11 items-center underline-offset-4 hover:text-lime hover:underline">
                  Cart
                </Link>
              </li>
            </ul>
          </nav>
        </div>
        <p
          aria-hidden="true"
          className="display-xl mt-16 -mb-2 text-center text-ivory/95 select-none"
        >
          APORIA
        </p>
        <p className="spec mt-6 flex flex-wrap justify-between gap-2 text-ivory/70">
          <span>© 2026 APORIA. Name is provisional pending trademark and domain checks.</span>
          <span>Demonstration listings only. Not an authorised reseller of any brand.</span>
        </p>
      </div>
    </footer>
  );
}
