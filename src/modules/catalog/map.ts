import type { ArtKind, ArtTone } from "../../lib/art-svg";
import type { Product } from "./types";

/**
 * Pure mapping from database rows to the storefront catalogue (no database, no Next.js), so it can be tested directly.
 * The repository reads five flat tables in parallel and hands the rows here; relations are joined in memory by id.
 */
export type CatalogueCategory = { slug: string; name: string; blurb: string };
export type Catalogue = { source: "database" | "static"; products: Product[]; categories: CatalogueCategory[] };

export type CategoryRow = { id: string; slug: string; name: string; blurb: string };
export type ProductRow = {
  id: string; slug: string; sku: string; name: string; brand: string; categoryId: string; tagline: string; description: string;
  highlights: string[]; pricePaise: number; compareAtPaise: number | null; isNew: boolean; bestseller: boolean; isDemo: boolean;
  listedAt: Date; artKind: string; artAccent: string; artTone: string; artTile: string;
};
export type ImageRow = { productId: string; kind: string; src: string | null; alt: string; credit: string | null; position: number };
export type SpecRow = { productId: string; label: string; value: string; position: number };
export type InventoryRow = { productId: string; quantity: number; reserved: number };

const groupByProduct = <T extends { productId: string; position: number }>(list: T[]) => {
  const m = new Map<string, T[]>();
  for (const x of list) {
    const bucket = m.get(x.productId);
    if (bucket) bucket.push(x);
    else m.set(x.productId, [x]);
  }
  for (const bucket of m.values()) bucket.sort((a, b) => a.position - b.position); // never depend on the database's row order
  return m;
};

export function buildCatalogue(cats: CategoryRow[], rows: ProductRow[], imageRows: ImageRow[], specRows: SpecRow[], inventoryRows: InventoryRow[]): Catalogue {
  const images = groupByProduct(imageRows);
  const specs = groupByProduct(specRows);
  const inventory = new Map(inventoryRows.map((i) => [i.productId, i]));
  const categorySlug = new Map(cats.map((c) => [c.id, c.slug]));
  const products: Product[] = rows.map((r) => {
    const inv = inventory.get(r.id);
    return {
      id: r.id,
      slug: r.slug,
      sku: r.sku,
      name: r.name,
      brand: r.brand,
      collection: categorySlug.get(r.categoryId) ?? "",
      tagline: r.tagline,
      description: r.description,
      highlights: r.highlights,
      specs: (specs.get(r.id) ?? []).map((s) => ({ label: s.label, value: s.value })),
      pricePaise: r.pricePaise,
      compareAtPaise: r.compareAtPaise ?? undefined,
      // Available units = on hand minus reserved. A missing inventory row means "not stocked".
      stock: inv ? Math.max(0, inv.quantity - inv.reserved) : 0,
      isNew: r.isNew || undefined,
      bestseller: r.bestseller || undefined,
      isDemo: r.isDemo,
      createdAt: r.listedAt.toISOString().slice(0, 10),
      art: { kind: r.artKind as ArtKind, accent: r.artAccent, tone: r.artTone as ArtTone, tile: r.artTile },
      images: (images.get(r.id) ?? []).map((i) => ({ kind: i.kind === "PHOTO" ? ("photo" as const) : ("render" as const), src: i.src ?? undefined, alt: i.alt, credit: i.credit ?? undefined })),
    };
  });
  return { source: "database", products, categories: cats.map((c) => ({ slug: c.slug, name: c.name, blurb: c.blurb })) };
}
