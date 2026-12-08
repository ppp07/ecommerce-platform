import "server-only";

import { unstable_cache } from "next/cache";

import type { ArtKind, ArtTone } from "@/lib/art-svg";
import { collections } from "@/lib/collections";
import { getDb, hasDatabase } from "@/lib/db";
import { products as seedProducts } from "./products";
import type { Product } from "./types";

export type CatalogueCategory = { slug: string; name: string; blurb: string };
export type Catalogue = { source: "database" | "static"; products: Product[]; categories: CatalogueCategory[] };

/** Revalidation window and tag. `revalidateTag(CATALOGUE_TAG)` refreshes it on demand. */
export const CATALOGUE_TAG = "catalogue";
const REVALIDATE_SECONDS = 300;

function staticCatalogue(): Catalogue {
  return {
    source: "static",
    products: seedProducts,
    categories: collections.map((c) => ({ slug: c.slug, name: c.name, blurb: c.blurb })),
  };
}

async function readDatabase(): Promise<Catalogue> {
  const db = getDb();
  const [cats, rows] = await Promise.all([
    db.category.findMany({ orderBy: { sortOrder: "asc" } }),
    db.product.findMany({
      where: { status: "PUBLISHED" }, // drafts and archived products never reach the storefront
      orderBy: { id: "asc" },
      include: {
        category: { select: { slug: true } },
        images: { orderBy: { position: "asc" } },
        specs: { orderBy: { position: "asc" } },
        inventory: true,
      },
    }),
  ]);
  const products: Product[] = rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    sku: r.sku,
    name: r.name,
    brand: r.brand,
    collection: r.category.slug,
    tagline: r.tagline,
    description: r.description,
    highlights: r.highlights,
    specs: r.specs.map((s) => ({ label: s.label, value: s.value })),
    pricePaise: r.pricePaise,
    compareAtPaise: r.compareAtPaise ?? undefined,
    // Available units = on hand minus reserved. A missing inventory row means "not stocked".
    stock: r.inventory ? Math.max(0, r.inventory.quantity - r.inventory.reserved) : 0,
    isNew: r.isNew || undefined,
    bestseller: r.bestseller || undefined,
    isDemo: r.isDemo,
    createdAt: r.listedAt.toISOString().slice(0, 10),
    art: { kind: r.artKind as ArtKind, accent: r.artAccent, tone: r.artTone as ArtTone, tile: r.artTile },
    images: r.images.map((i) => ({ kind: i.kind === "PHOTO" ? "photo" : "render", src: i.src, alt: i.alt, credit: i.credit ?? undefined })),
  }));
  return { source: "database", products, categories: cats.map((c) => ({ slug: c.slug, name: c.name, blurb: c.blurb })) };
}

const cachedDatabase = unstable_cache(readDatabase, ["catalogue:v1"], { tags: [CATALOGUE_TAG], revalidate: REVALIDATE_SECONDS });

/**
 * The whole catalogue (25 products) in one cached read; every other query derives from it in memory.
 * With DATABASE_URL set this reads Postgres and FAILS LOUDLY if the database is unreachable (no silent
 * fallback that could mask a misconfigured deployment). Without DATABASE_URL (CI, offline) it serves
 * the static seed data, which is what the database is seeded from.
 */
export async function loadCatalogue(): Promise<Catalogue> {
  return hasDatabase() ? cachedDatabase() : staticCatalogue();
}
