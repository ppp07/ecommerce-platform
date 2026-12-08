import type { ArtKind, ArtTone } from "@/lib/art-svg";

/**
 * Catalogue types: the storefront view of a product. Mapped from the Prisma models in
 * `repository.ts` (or from the static seed data when no database is configured).
 * Money is integer paise.
 */
export type ProductBadge = "New" | "Bestseller" | "Sale" | "Low stock" | "Sold out";

export type ProductImage = {
  /** "render" = original procedural 3D render (contained on the studio backdrop); "photo" = photograph (covers). */
  kind?: "render" | "photo";
  /** Public path or URL once real photography exists. Absent while art is a placeholder. */
  src?: string;
  alt: string;
  /** Required for any licensed/third-party photo. */
  credit?: string;
};

export type Product = {
  id: string;
  slug: string;
  sku: string;
  name: string;
  /** Fictional demo brand. Never a real manufacturer. */
  brand: string;
  collection: string; // collection slug
  tagline: string;
  description: string;
  /** Three short strings shown on cards. */
  highlights: string[];
  specs: { label: string; value: string }[];
  pricePaise: number;
  compareAtPaise?: number;
  stock: number;
  isNew?: boolean;
  bestseller?: boolean;
  /** Always true until the database milestone: these are demonstration records. */
  isDemo: boolean;
  createdAt: string; // ISO date
  art: { kind: ArtKind; accent: string; tone: ArtTone; tile: string };
  /** Photography slot: when populated, <ProductImage> prefers these over art. */
  images?: ProductImage[];
};

export type Sort = "featured" | "price-asc" | "price-desc" | "newest";
