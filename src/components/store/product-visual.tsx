import Image from "next/image";

import { ProductArt } from "@/components/store/product-art";
import type { ArtVariant } from "@/lib/art-svg";
import { cn } from "@/lib/utils";
import { hasRender, renderSrc } from "@/lib/renders";
import type { Product } from "@/modules/catalog/types";

/**
 * Single place that decides how a product is drawn.
 *  - `images[n].kind === "render"` (every catalogue product: the original 3D renders in /public/products)
 *    is contained on the dark studio backdrop.
 *  - `kind === "photo"` fills its frame (licensed or self-shot photography).
 *  - With no image rows, per-kind renders / generated SVG art stand in.
 * Photography drops in with ZERO component changes: add a ProductImage row with kind PHOTO.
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
  if (img?.src && img.kind === "render") {
    return (
      <Image
        src={img.src}
        alt={view === 0 ? img.alt : ""}
        fill
        sizes={sizes}
        priority={priority}
        className={cn("object-contain", className)}
      />
    );
  }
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
  if (hasRender(product.art.kind)) {
    return (
      <Image
        src={renderSrc(product.art.kind, view)}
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
