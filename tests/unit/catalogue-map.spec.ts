import { expect, test } from "@playwright/test";

import { buildCatalogue, type CategoryRow, type ImageRow, type InventoryRow, type ProductRow, type SpecRow } from "../../src/modules/catalog/map";

const cats: CategoryRow[] = [{ id: "c1", slug: "audio", name: "Audio", blurb: "Sound." }];
const product = (over: Partial<ProductRow> = {}): ProductRow => ({
  id: "p1", slug: "a", sku: "SKU-1", name: "A", brand: "B", categoryId: "c1", tagline: "t", description: "d", highlights: ["h"],
  pricePaise: 12_345_00, compareAtPaise: null, isNew: false, bestseller: false, isDemo: true, listedAt: new Date("2026-12-01T10:00:00Z"),
  artKind: "headphones", artAccent: "#fff", artTone: "light", artTile: "var(--x)", ...over,
});
const build = (p: ProductRow[], inv: InventoryRow[] = [], img: ImageRow[] = [], spec: SpecRow[] = []) => buildCatalogue(cats, p, img, spec, inv);

test.describe("stock and price (the values a customer buys on)", () => {
  test("available stock is on hand minus reserved", () => {
    expect(build([product()], [{ productId: "p1", quantity: 10, reserved: 3 }]).products[0].stock).toBe(7);
  });
  test("never negative, even if reservations exceed stock", () => {
    expect(build([product()], [{ productId: "p1", quantity: 2, reserved: 5 }]).products[0].stock).toBe(0);
  });
  test("a product with no inventory row is NOT stocked, not unlimited", () => {
    expect(build([product()], []).products[0].stock).toBe(0);
  });
  test("inventory is matched by product, never by position", () => {
    const r = build([product({ id: "p1", slug: "a" }), product({ id: "p2", slug: "b" })], [{ productId: "p2", quantity: 9, reserved: 0 }, { productId: "p1", quantity: 1, reserved: 0 }]);
    expect(r.products.map((p) => [p.slug, p.stock])).toEqual([["a", 1], ["b", 9]]);
  });
  test("prices pass through exactly in paise; compare-at only when set", () => {
    const r = build([product({ pricePaise: 4_99_900, compareAtPaise: 5_99_900 }), product({ id: "p2", slug: "b", compareAtPaise: null })]);
    expect(r.products[0]).toMatchObject({ pricePaise: 4_99_900, compareAtPaise: 5_99_900 });
    expect(r.products[1].compareAtPaise).toBeUndefined();
  });
});

test.describe("relations", () => {
  test("images and specs follow `position`, whatever order the database returns them in", () => {
    const img = (position: number, alt: string): ImageRow => ({ productId: "p1", kind: "RENDER", src: `/x-${alt}.png`, alt, credit: null, position });
    const spec = (position: number, label: string): SpecRow => ({ productId: "p1", label, value: "v", position });
    const r = build([product()], [], [img(2, "c"), img(0, "a"), img(1, "b")], [spec(1, "y"), spec(0, "x")]);
    expect(r.products[0].images!.map((i) => i.alt)).toEqual(["a", "b", "c"]);
    expect(r.products[0].specs.map((s) => s.label)).toEqual(["x", "y"]);
  });
  test("rows of other products never leak across", () => {
    const r = build([product({ id: "p1", slug: "a" }), product({ id: "p2", slug: "b" })], [], [{ productId: "p2", kind: "PHOTO", src: "/p2.jpg", alt: "p2", credit: "Credit", position: 0 }]);
    expect(r.products[0].images).toEqual([]);
    expect(r.products[1].images).toEqual([{ kind: "photo", src: "/p2.jpg", alt: "p2", credit: "Credit" }]);
  });
  test("category slug is resolved by id; categories pass through in the order given", () => {
    const r = buildCatalogue([...cats, { id: "c2", slug: "desk", name: "Desk", blurb: "Work." }], [product({ categoryId: "c2" })], [], [], []);
    expect(r.products[0].collection).toBe("desk");
    expect(r.categories.map((c) => c.slug)).toEqual(["audio", "desk"]);
    expect(r.source).toBe("database");
  });
  test("an empty catalogue is valid", () => {
    expect(buildCatalogue([], [], [], [], [])).toEqual({ source: "database", products: [], categories: [] });
  });
});
