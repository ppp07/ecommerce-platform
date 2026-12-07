import Link from "next/link";

import { ProductArt } from "@/components/store/product-art";
import { Price } from "@/components/store/price";
import type { DemoProduct } from "@/modules/catalog/demo-products";

/**
 * Product card conventions
 * - The whole card is one link; name is the accessible label.
 * - Image tile first (tinted, product on the tile), then collection, name,
 *   specs in technical type, price in INR.
 * - Hover lifts the product 4px and nothing else. Only on hover-capable devices.
 * - Demo listings are always badged.
 */
export function ProductCard({ product }: { product: DemoProduct }) {
  return (
    <article className="group relative">
      <div
        className="relative aspect-[4/5] overflow-hidden rounded-(--radius-tile) p-10"
        style={{ background: product.tile }}
      >
        <span className="spec absolute top-3 left-3 rounded-full bg-ink px-2.5 py-1 text-ivory">
          Demo listing
        </span>
        <div className="h-full w-full transition-transform duration-300 ease-(--ease-aporia) [@media(hover:hover)]:group-hover:-translate-y-1">
          <ProductArt kind={product.art} />
        </div>
      </div>
      <div className="mt-4 space-y-2">
        <p className="spec text-mute">{product.collection}</p>
        <h3 className="font-display text-xl leading-tight font-semibold tracking-tight">
          <Link
            href={`/collections/${product.collection.toLowerCase().replace(/ /g, "-")}`}
            className="after:absolute after:inset-0 after:content-['']"
          >
            {product.name}
          </Link>
        </h3>
        <ul className="spec flex flex-wrap gap-x-3 text-mute">
          {product.specs.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        <Price paise={product.pricePaise} className="block pt-1 text-lg" />
      </div>
    </article>
  );
}
