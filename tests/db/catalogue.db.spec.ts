import { existsSync } from "node:fs";
import { join } from "node:path";

import { PrismaPg } from "@prisma/adapter-pg";
import { expect, test } from "@playwright/test";

import { PrismaClient } from "../../src/generated/prisma/client";
import { assertSafeBranch } from "../../scripts/db/guard";
import baseline from "../fixtures/catalogue-baseline.json" with { type: "json" };

/**
 * Database-backed catalogue tests. Run with `pnpm test:db` against the Neon DEV branch only.
 * They are read-only except the constraint tests, which always roll back (sentinel throw), so no row
 * ever persists. Skipped when no database is configured (CI).
 */
try {
  process.loadEnvFile(".env.local");
} catch {
  /* no .env.local */
}

test.skip(!process.env.DATABASE_URL, "DATABASE_URL not set: database tests skipped");

class Rollback extends Error {}
let db: PrismaClient;

test.beforeAll(() => {
  assertSafeBranch(); // dev only; throws on production or an unknown branch
  db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL!, max: 2 }) });
});
test.afterAll(async () => db?.$disconnect());

test("guard refuses production and unknown branches", () => {
  const saved = process.env.NEON_BRANCH;
  try {
    for (const b of ["production", "main", "", "staging"]) {
      process.env.NEON_BRANCH = b;
      expect(() => assertSafeBranch(), b).toThrow(/Refusing/);
    }
    process.env.NEON_BRANCH = "dev";
    expect(assertSafeBranch()).toBe("dev");
  } finally {
    // Assigning undefined to process.env stores the STRING "undefined", which later made the guard refuse every other
    // database test in this worker (only when no NEON_BRANCH is set, as in CI). Restore by deleting instead.
    if (saved === undefined) delete process.env.NEON_BRANCH;
    else process.env.NEON_BRANCH = saved;
  }
});

test("guard accepts a throwaway local Postgres only when no Neon branch is declared", () => {
  const saved = { b: process.env.NEON_BRANCH, u: process.env.DATABASE_URL, x: process.env.DATABASE_URL_UNPOOLED };
  try {
    delete process.env.NEON_BRANCH;
    delete process.env.DATABASE_URL_UNPOOLED;
    process.env.DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/aporia_ci";
    expect(assertSafeBranch()).toBe("local");
    for (const hostile of [
      "postgresql://u:p@ep-cool-123.c-2.ap-southeast-1.aws.neon.tech/neondb",
      "postgresql://u:p@localhost.evil.example/db",
      "postgresql://u:p@evil.example/db?host=localhost",
      "not a url",
    ]) {
      process.env.DATABASE_URL = hostile;
      expect(() => assertSafeBranch(), hostile).toThrow(/Refusing/);
    }
    process.env.DATABASE_URL = "postgresql://u:p@localhost:5432/db"; // local pooled, remote direct: refused
    process.env.DATABASE_URL_UNPOOLED = "postgresql://u:p@ep-x.neon.tech/neondb";
    expect(() => assertSafeBranch()).toThrow(/Refusing/);
    process.env.DATABASE_URL_UNPOOLED = "postgresql://u:p@localhost:5432/db";
    process.env.NEON_BRANCH = "production"; // a declared Neon branch always wins over a local-looking URL
    expect(() => assertSafeBranch()).toThrow(/Refusing/);
  } finally {
    for (const [k, v] of [["NEON_BRANCH", saved.b], ["DATABASE_URL", saved.u], ["DATABASE_URL_UNPOOLED", saved.x]] as const) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});

test("seeded counts: 5 categories, 25 products, 50 images, 25 inventory rows", async () => {
  expect(await db.category.count()).toBe(5);
  expect(await db.product.count()).toBe(25);
  expect(await db.productImage.count()).toBe(50);
  expect(await db.inventoryItem.count()).toBe(25);
  expect(await db.productSpec.count()).toBe(baseline.reduce((n, p) => n + p.specs.length, 0));
});

test("every product matches the pre-database baseline (names, copy, INR paise, category, specs, stock)", async () => {
  const rows = await db.product.findMany({
    include: { category: true, specs: { orderBy: { position: "asc" } }, inventory: true },
    orderBy: { id: "asc" },
  });
  expect(rows.map((r) => r.id)).toEqual(baseline.map((b) => b.id));
  for (const [i, r] of rows.entries()) {
    const b = baseline[i];
    expect(Number.isInteger(r.pricePaise), `${b.id} price is integer paise`).toBe(true);
    expect({
      slug: r.slug, sku: r.sku, name: r.name, brand: r.brand, tagline: r.tagline, description: r.description,
      highlights: r.highlights, pricePaise: r.pricePaise, compareAtPaise: r.compareAtPaise, collection: r.category.slug,
      isNew: r.isNew, bestseller: r.bestseller, createdAt: r.listedAt.toISOString().slice(0, 10), stock: r.inventory?.quantity,
      specs: r.specs.map((s) => ({ label: s.label, value: s.value })),
    }, b.id).toEqual({
      slug: b.slug, sku: b.sku, name: b.name, brand: b.brand, tagline: b.tagline, description: b.description,
      highlights: b.highlights, pricePaise: b.pricePaise, compareAtPaise: b.compareAtPaise, collection: b.collection,
      isNew: b.isNew, bestseller: b.bestseller, createdAt: b.createdAt, stock: b.stock, specs: b.specs,
    });
  }
});

test("each product has two render images that exist on disk, at the expected paths", async () => {
  const images = await db.productImage.findMany({ orderBy: [{ productId: "asc" }, { position: "asc" }] });
  const slugs = new Map(baseline.map((b) => [b.id, b.slug]));
  const seen = new Set<string>();
  for (const img of images) {
    const slug = slugs.get(img.productId)!;
    expect(img.kind).toBe("RENDER");
    expect(img.src).toBe(`/products/${slug}-${img.position === 0 ? "a" : "b"}.png`);
    expect(existsSync(join(process.cwd(), "public", img.src)), img.src).toBe(true);
    expect(seen.has(img.src), `duplicate image path ${img.src}`).toBe(false);
    seen.add(img.src);
  }
  expect(seen.size).toBe(50);
});

/** Runs `attempt` in a transaction that ALWAYS rolls back; resolves with what the database said. */
async function attempt(fn: (tx: Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0]) => Promise<unknown>) {
  try {
    await db.$transaction(async (tx) => {
      await fn(tx);
      throw new Rollback(); // reached only if the database accepted the write: still rolled back
    });
  } catch (e) {
    return e;
  }
}

const valid = (categoryId: string, over: Record<string, unknown> = {}) => ({
  id: "prod_zz1", slug: "zz-constraint-probe", sku: "APO-ZZZ-901", name: "Probe", brand: "Probe", categoryId, tagline: "t",
  description: "d", highlights: ["a", "b", "c"], pricePaise: 1000, artKind: "x", artAccent: "x", artTone: "x", artTile: "x",
  listedAt: new Date("2026-01-01"), ...over,
});

test.describe("constraints reject bad writes (all rolled back)", () => {
  let categoryId: string;
  test.beforeAll(async () => {
    categoryId = (await db.category.findFirstOrThrow()).id;
  });

  test("control: a valid product is accepted, then rolled back", async () => {
    const e = await attempt((tx) => tx.product.create({ data: valid(categoryId) }));
    expect(e).toBeInstanceOf(Rollback);
    expect(await db.product.count({ where: { id: "prod_zz1" } })).toBe(0);
  });

  for (const [name, over] of [
    ["zero price", { pricePaise: 0 }],
    ["negative price", { pricePaise: -5 }],
    ["compare-at not above price", { compareAtPaise: 1000 }],
    ["more than 3 highlights", { highlights: ["a", "b", "c", "d"] }],
    ["malformed slug", { slug: "Not A Slug" }],
    ["duplicate sku", { sku: "APO-AUD-001" }],
    ["duplicate slug", { slug: "open-back-studio-headphones" }],
    ["unknown category", { categoryId: "does-not-exist" }],
  ] as const) {
    test(`product: ${name}`, async () => {
      const e = await attempt((tx) => tx.product.create({ data: valid(categoryId, over) }));
      expect(e, "database must reject this").not.toBeInstanceOf(Rollback);
    });
  }

  test("inventory: negative quantity and reserved > quantity are rejected", async () => {
    const p = await db.product.findFirstOrThrow({ where: { inventory: { is: null } } }).catch(() => null);
    // All seeded products already have inventory: probe through a throwaway product inside the rollback.
    for (const inv of [{ quantity: -1 }, { quantity: 3, reserved: 4 }]) {
      const e = await attempt(async (tx) => {
        await tx.product.create({ data: valid(categoryId) });
        await tx.inventoryItem.create({ data: { productId: "prod_zz1", ...inv } });
      });
      expect(e, JSON.stringify(inv)).not.toBeInstanceOf(Rollback);
    }
    expect(p).toBeNull();
  });

  test("image: duplicate position and non-public src are rejected", async () => {
    const dupe = await attempt((tx) => tx.productImage.create({ data: { productId: "prod_001", src: "/products/x.png", alt: "x", position: 0 } }));
    expect(dupe).not.toBeInstanceOf(Rollback);
    const bad = await attempt((tx) => tx.productImage.create({ data: { productId: "prod_001", src: "https://hotlink.example/x.png", alt: "x", position: 9 } }));
    expect(bad).not.toBeInstanceOf(Rollback);
  });

  test("nothing leaked: counts unchanged after the probes", async () => {
    expect(await db.product.count()).toBe(25);
    expect(await db.inventoryItem.count()).toBe(25);
    expect(await db.productImage.count()).toBe(50);
  });
});

test("a category with products cannot be deleted (Restrict), and the delete is rolled back", async () => {
  const e = await attempt((tx) => tx.category.delete({ where: { slug: "audio" } }));
  expect(e).not.toBeInstanceOf(Rollback);
  expect(await db.category.count()).toBe(5);
});
