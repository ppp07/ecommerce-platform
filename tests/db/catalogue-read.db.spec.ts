import { PrismaPg } from "@prisma/adapter-pg";
import { expect, test } from "@playwright/test";

import { PrismaClient } from "../../src/generated/prisma/client";
import { assertSafeBranch } from "../../scripts/db/guard";
import { buildCatalogue } from "../../src/modules/catalog/map";

/**
 * Day 40: the catalogue is read as five flat queries in parallel and joined in memory. This proves the result is
 * IDENTICAL to the nested-include read it replaced, on real data (read-only; Neon dev branch only, skipped without a
 * database): same products in the same order, same stock, price, images and specs.
 */
try {
  process.loadEnvFile(".env.local");
} catch {
  /* no .env.local */
}
test.skip(!process.env.DATABASE_URL, "DATABASE_URL not set: database tests skipped");

let db: PrismaClient;
test.beforeAll(() => {
  assertSafeBranch();
  db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL!, max: 4 }) });
});
test.afterAll(async () => db?.$disconnect());

test("flat parallel reads map to exactly what the nested include read produced", async () => {
  const [cats, rows, images, specs, inventory] = await Promise.all([
    db.category.findMany({ orderBy: { sortOrder: "asc" } }),
    db.product.findMany({ where: { status: "PUBLISHED" }, orderBy: { id: "asc" } }),
    db.productImage.findMany({ orderBy: [{ productId: "asc" }, { position: "asc" }] }),
    db.productSpec.findMany({ orderBy: [{ productId: "asc" }, { position: "asc" }] }),
    db.inventoryItem.findMany(),
  ]);
  const flat = buildCatalogue(cats, rows, images, specs, inventory);

  const nested = await db.product.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { id: "asc" },
    include: { category: { select: { slug: true } }, images: { orderBy: { position: "asc" } }, specs: { orderBy: { position: "asc" } }, inventory: true },
  });
  expect(flat.products.length).toBe(nested.length);
  expect(flat.products.length).toBeGreaterThan(0);
  for (const [i, n] of nested.entries()) {
    const f = flat.products[i];
    expect(f.id, `order ${i}`).toBe(n.id);
    expect(f.collection, n.slug).toBe(n.category.slug);
    expect(f.stock, `${n.slug} stock`).toBe(n.inventory ? Math.max(0, n.inventory.quantity - n.inventory.reserved) : 0);
    expect(f.pricePaise, `${n.slug} price`).toBe(n.pricePaise);
    expect(f.compareAtPaise, `${n.slug} compare-at`).toBe(n.compareAtPaise ?? undefined);
    expect(f.images!.map((x) => x.src), `${n.slug} images`).toEqual(n.images.map((x) => x.src ?? undefined));
    expect(f.specs, `${n.slug} specs`).toEqual(n.specs.map((s) => ({ label: s.label, value: s.value })));
  }
  expect(flat.categories.map((c) => c.slug)).toEqual(cats.map((c) => c.slug));
});
