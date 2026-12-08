import { expect, test } from "@playwright/test";

import { collections } from "../../src/lib/collections";
import { products } from "../../src/modules/catalog/products";
import { CatalogueValidationError, validateCatalogue } from "../../src/modules/catalog/schema";
import baseline from "../fixtures/catalogue-baseline.json" with { type: "json" };

// No browser or database: validates the seed source that the database is seeded from.
const slugs = collections.map((c) => c.slug);
const clone = () => structuredClone(products);

test.describe("catalogue validation", () => {
  test("seed data is valid: 25 products, unique ids/slugs/SKUs, integer paise", () => {
    expect(validateCatalogue(clone(), slugs)).toHaveLength(25);
    expect(products.every((p) => Number.isInteger(p.pricePaise) && (p.compareAtPaise === undefined || Number.isInteger(p.compareAtPaise)))).toBe(true);
  });

  test("seed data is unchanged from the pre-database baseline (prices, copy, categories)", () => {
    for (const b of baseline) {
      const p = products.find((x) => x.id === b.id)!;
      expect(
        { name: p.name, description: p.description, tagline: p.tagline, collection: p.collection, pricePaise: p.pricePaise, compareAtPaise: p.compareAtPaise ?? null, stock: p.stock, specs: p.specs },
        b.id,
      ).toEqual({ name: b.name, description: b.description, tagline: b.tagline, collection: b.collection, pricePaise: b.pricePaise, compareAtPaise: b.compareAtPaise, stock: b.stock, specs: b.specs });
    }
  });

  test("every product has two distinct render paths and no image is shared", () => {
    const srcs = products.flatMap((p) => (p.images ?? []).map((i) => i.src));
    expect(srcs).toHaveLength(50);
    expect(new Set(srcs).size).toBe(50);
  });

  const bad: [string, (p: ReturnType<typeof clone>) => void][] = [
    ["fractional price", (l) => { l[0].pricePaise = 99.5; }],
    ["zero price", (l) => { l[0].pricePaise = 0; }],
    ["compare-at not above price", (l) => { l[0].compareAtPaise = l[0].pricePaise; }],
    ["negative stock", (l) => { l[0].stock = -1; }],
    ["four highlights", (l) => { l[0].highlights = ["a", "b", "c", "d"]; }],
    ["bad slug", (l) => { l[0].slug = "Bad Slug"; }],
    ["bad sku", (l) => { l[0].sku = "sku-1"; }],
    ["duplicate slug", (l) => { l[1].slug = l[0].slug; }],
    ["duplicate sku", (l) => { l[1].sku = l[0].sku; }],
    ["unknown collection", (l) => { l[0].collection = "toys"; }],
    ["hotlinked image", (l) => { l[0].images = [{ kind: "photo", src: "https://example.com/x.jpg", alt: "x" }]; }],
  ];
  for (const [name, mutate] of bad) {
    test(`rejects: ${name}`, () => {
      const list = clone();
      mutate(list);
      expect(() => validateCatalogue(list, slugs)).toThrow(CatalogueValidationError);
    });
  }
});
