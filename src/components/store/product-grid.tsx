import { Reveal } from "@/components/motion/reveal";
import { ProductCard } from "@/components/store/product-card";
import type { Product } from "@/modules/catalog/types";

export function ProductGrid({ products, label }: { products: Product[]; label: string }) {
  return (
    <ul aria-label={label} className="grid grid-cols-1 gap-x-5 gap-y-12 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {products.map((p, i) => (
        <li key={p.id} className="h-full">
          <Reveal delay={(i % 4) * 0.07} className="h-full">
            <ProductCard product={p} />
          </Reveal>
        </li>
      ))}
    </ul>
  );
}
