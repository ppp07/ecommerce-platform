import "server-only";

import { unstable_cache } from "next/cache";
import { connection } from "next/server";

import { collections } from "@/lib/collections";
import { getDb, hasDatabase } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { products as seedProducts } from "./products";
import { buildCatalogue, type Catalogue } from "./map";

export type { Catalogue, CatalogueCategory } from "./map";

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
  // Five independent reads issued TOGETHER: a cache miss costs about one round trip instead of one per relation in
  // sequence (Day 40, cold read on a laptop-to-Neon link: about 1.3 s to about 0.9 s; see docs/DAY-40-REPORT.md). Related rows are joined in memory by product id. Nested
  // `include` and Prisma's join strategy were deliberately not used (the latter is a preview feature in this version).
  const [cats, rows, imageRows, specRows, inventoryRows] = await Promise.all([
    db.category.findMany({ orderBy: { sortOrder: "asc" } }),
    db.product.findMany({ where: { status: "PUBLISHED" }, orderBy: { id: "asc" } }), // drafts and archived products never reach the storefront
    db.productImage.findMany({ orderBy: [{ productId: "asc" }, { position: "asc" }] }),
    db.productSpec.findMany({ orderBy: [{ productId: "asc" }, { position: "asc" }] }),
    db.inventoryItem.findMany(),
  ]);
  return buildCatalogue(cats, rows, imageRows, specRows, inventoryRows);
}

const cachedDatabase = unstable_cache(readDatabase, ["catalogue:v1"], { tags: [CATALOGUE_TAG], revalidate: REVALIDATE_SECONDS });

/**
 * Concurrent requests that arrive while the cache is empty or being refreshed share ONE read instead of each starting
 * their own (measured: 8 simultaneous cold requests ran two full loads). Only requests in flight at the same moment share
 * it; nothing is kept afterwards, so this adds no staleness beyond the cache window, and a failure is shared by those
 * callers and then forgotten (errors are never cached).
 */
let inflight: Promise<Catalogue> | undefined;
const sharedRead = (): Promise<Catalogue> => (inflight ??= cachedDatabase().finally(() => (inflight = undefined)));

/**
 * The whole catalogue (25 products) in one cached read; every other query derives from it in memory.
 * With DATABASE_URL set this reads Postgres and FAILS LOUDLY if the database is unreachable (no silent
 * fallback that could mask a misconfigured deployment). Without DATABASE_URL (development, local tests) it serves
 * the static seed data, which is what the database is seeded from. A production server without DATABASE_URL refuses
 * (src/lib/env), so the fallback can never mask a misconfigured deployment.
 */
export async function loadCatalogue(): Promise<Catalogue> {
  // The catalogue is runtime data. `connection()` ends any prerender at this point, so `next build` never reads the
  // database (or the seed) and never bakes catalogue state into HTML, whether or not DATABASE_URL happens to be set
  // at build time. Every route that shows the catalogue renders per request; the 300 s tagged cache below keeps
  // that to one database read per window.
  await connection();
  getEnv(); // production without DATABASE_URL (or any other required setting) throws here: seed data is never served by a misconfigured production server
  return hasDatabase() ? sharedRead() : staticCatalogue();
}
