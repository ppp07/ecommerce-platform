import Image from "next/image";

import { ProductArt } from "@/components/store/product-art";
import type { ArtVariant } from "@/lib/art-svg";
import { cn } from "@/lib/utils";
import { hasProductRender, hasRender, productRenderSrc, renderSrc } from "@/lib/renders";
import type { Product } from "@/modules/catalog/types";

/**
 * Single place that decides how a product is drawn.
 *  - If `product.images[n].src` exists (licensed or self-shot photography, stored under
 *    /public/products), it is rendered with next/image.
 *  - Otherwise the temporary original art stands in.
 * Photography drops in with ZERO component changes: just populate `images` on the product.
 */
export function ProductVisual({
  product,
  view = 0,
  className,
  sizes = "(min-width: 1024px) 25vw, 50vw",
  priority,
}: {
  product: Product;
  view?: 0 | 1;
  className?: string;
  sizes?: string;
  priority?: boolean;
}) {
  const img = product.images?.[view] ?? (view === 1 ? product.images?.[0] : undefined);
  if (img?.src) {
    // Photographs fill their frame. With a single photo, view 2 is a detail crop of it.
    const detail = view === 1 && !product.images?.[1];
    return (
      <Image
        src={img.src}
        alt={view === 1 && detail ? "" : img.alt}
        fill
        sizes={sizes}
        priority={priority}
        className={cn("object-cover", detail && "origin-[35%_60%] scale-[1.6]", className)}
      />
    );
  }
  const own = hasProductRender(product.slug);
  if (own || hasRender(product.art.kind)) {
    return (
      <Image
        src={own ? productRenderSrc(product.slug, view) : renderSrc(product.art.kind, view)}
        alt={view === 0 ? `3D render of ${product.name}` : ""}
        fill
        sizes={sizes}
        priority={priority}
        className={cn("object-contain", className)}
      />
    );
  }
  return <ProductArt kind={product.art.kind} variant={(view === 0 ? "a" : "b") as ArtVariant} accent={product.art.accent} tone={product.art.tone} className={className} />;
}
