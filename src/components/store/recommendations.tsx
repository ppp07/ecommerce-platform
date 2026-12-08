"use client";

import Link from "next/link";

import { Price } from "@/components/store/price";
import { ProductVisual } from "@/components/store/product-visual";
import { useCatalogue } from "@/components/store/catalogue-provider";
import { sortProducts } from "@/modules/catalog/helpers";
import { productBg } from "@/lib/renders";

/** "You might also like": deterministic picks (bestsellers not already in the cart). */
export function Recommendations({ excludeIds = [], onNavigate, compact }: { excludeIds?: string[]; onNavigate?: () => void; compact?: boolean }) {
  const { products } = useCatalogue();
  const picks = sortProducts(products, "featured").filter((p) => !excludeIds.includes(p.id) && p.stock > 0).slice(0, compact ? 3 : 4);
  return (
    <section aria-label="You might also like">
      <h2 className="spec mb-3 text-mute">You might also like</h2>
      <ul className={compact ? "space-y-3" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-4"}>
        {picks.map((p) => (
          <li key={p.id}>
            <Link href={`/products/${p.slug}`} onClick={onNavigate} className="group flex items-center gap-3">
              <span className="relative size-16 shrink-0 rounded-(--radius-card) p-2 transition-transform group-hover:-translate-y-0.5" style={{ background: productBg(p) }}>
                <ProductVisual product={p} sizes="64px" />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium group-hover:underline">{p.name}</span>
                <Price paise={p.pricePaise} className="text-sm text-mute" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
