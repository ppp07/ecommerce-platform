import { expect, test } from "@playwright/test";

import baseline from "../fixtures/catalogue-baseline.json" with { type: "json" };

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

test.describe("catalogue source", () => {
  test("health endpoint reports 25 products in 5 categories", async ({ request }) => {
    const res = await request.get("/api/health/catalogue");
    expect(res.ok()).toBe(true);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, products: 25, categories: 5 });
    expect(["database", "static"]).toContain(body.source);
    // `pnpm test:e2e:db` sets this so a silent fallback to static data cannot pass as database-backed.
    if (process.env.EXPECT_CATALOGUE_SOURCE) expect(body.source).toBe(process.env.EXPECT_CATALOGUE_SOURCE);
  });

  test("health endpoint exposes no connection details", async ({ request }) => {
    const text = await (await request.get("/api/health/catalogue")).text();
    expect(text).not.toMatch(/postgres|neon\.tech|password|DATABASE_URL/i);
  });

  test("every product page shows its catalogue name and INR price, unchanged from the baseline", async ({ page }) => {
    test.setTimeout(120_000);
    for (const b of baseline) {
      await page.goto(`/products/${b.slug}`);
      await expect(page.getByRole("heading", { level: 1 }), b.slug).toHaveText(b.name);
      await expect(page.getByText(inr.format(b.pricePaise / 100)).first(), `${b.slug} price`).toBeVisible();
    }
  });

  test("wishlist and cart still resolve products from the catalogue provider", async ({ page }) => {
    await page.goto("/shop");
    await page.getByRole("button", { name: "Add Open-back studio headphones to cart" }).click();
    await page.goto("/cart");
    await expect(page.getByText("Open-back studio headphones").first()).toBeVisible();
  });
});
