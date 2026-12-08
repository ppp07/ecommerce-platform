/**
 * Seeds the catalogue (5 categories, 25 products, 50 images, specs, inventory) into the Neon DEV branch.
 *
 *   pnpm db:seed
 *
 * Safe by construction:
 *  - refuses to run unless NEON_BRANCH is allow-listed (default: dev only; never production),
 *  - only upserts (no delete, no truncate, no reset), so it is idempotent,
 *  - catalogue content is synced to the seed source; inventory rows are CREATE-ONLY so stock that
 *    changes later is never overwritten by re-seeding,
 *  - validates every record with zod before writing, inside one transaction.
 */
try {
  process.loadEnvFile(".env.local");
} catch {
  /* env may come from the shell */
}

import { collections } from "@/lib/collections";
import { getDb } from "@/lib/db";
import { products } from "@/modules/catalog/products";
import { validateCatalogue } from "@/modules/catalog/schema";
import { assertSafeBranch } from "./guard";

async function main() {
  const branch = assertSafeBranch();
  validateCatalogue(products, collections.map((c) => c.slug));
  const db = getDb();

  const categoryIds = new Map<string, string>();
  await db.$transaction(
    async (tx) => {
      for (const [i, c] of collections.entries()) {
        const row = await tx.category.upsert({
          where: { slug: c.slug },
          update: { name: c.name, blurb: c.blurb, sortOrder: i },
          create: { slug: c.slug, name: c.name, blurb: c.blurb, sortOrder: i },
        });
        categoryIds.set(c.slug, row.id);
      }

      for (const p of products) {
        const data = {
          slug: p.slug,
          sku: p.sku,
          name: p.name,
          brand: p.brand,
          categoryId: categoryIds.get(p.collection)!,
          tagline: p.tagline,
          description: p.description,
          highlights: p.highlights,
          pricePaise: p.pricePaise,
          compareAtPaise: p.compareAtPaise ?? null,
          isNew: !!p.isNew,
          bestseller: !!p.bestseller,
          isDemo: p.isDemo,
          artKind: p.art.kind,
          artAccent: p.art.accent,
          artTone: p.art.tone,
          artTile: p.art.tile,
          listedAt: new Date(`${p.createdAt}T00:00:00.000Z`),
        };
        await tx.product.upsert({ where: { id: p.id }, update: data, create: { id: p.id, ...data } });

        for (const [position, img] of (p.images ?? []).entries()) {
          if (!img.src) continue;
          const d = { kind: img.kind === "photo" ? ("PHOTO" as const) : ("RENDER" as const), src: img.src, alt: img.alt, credit: img.credit ?? null };
          await tx.productImage.upsert({ where: { productId_position: { productId: p.id, position } }, update: d, create: { productId: p.id, position, ...d } });
        }
        for (const [position, s] of p.specs.entries()) {
          await tx.productSpec.upsert({
            where: { productId_position: { productId: p.id, position } },
            update: { label: s.label, value: s.value },
            create: { productId: p.id, position, label: s.label, value: s.value },
          });
        }
        // Create-only: never overwrite stock that may have changed since the first seed.
        await tx.inventoryItem.upsert({ where: { productId: p.id }, update: {}, create: { productId: p.id, quantity: p.stock } });
      }
    },
    { timeout: 120_000, maxWait: 30_000 },
  );

  const [c, p, i, s, inv] = await Promise.all([db.category.count(), db.product.count(), db.productImage.count(), db.productSpec.count(), db.inventoryItem.count()]);
  console.log(`Seeded Neon branch "${branch}": ${c} categories, ${p} products, ${i} images, ${s} specs, ${inv} inventory rows.`);
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
