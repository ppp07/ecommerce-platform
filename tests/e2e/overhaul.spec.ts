import { expect, test } from "@playwright/test";

const routes = [
  "/", "/shop", "/collections/audio", "/products/open-back-studio-headphones", "/search?q=keyboard",
  "/cart", "/wishlist", "/login", "/register", "/forgot-password", "/account", "/account/orders",
  "/account/orders/ord_0001", "/gadget-match",
  "/admin", "/admin/products", "/admin/products/new", "/admin/products/prod_001/edit",
  "/admin/categories", "/admin/orders", "/admin/orders/ord_0001", "/admin/customers",
];

test.describe("every route renders without horizontal overflow", () => {
  for (const r of routes) {
    test(r, async ({ page }) => {
      const res = await page.goto(r);
      expect(res?.status()).toBe(200);
      await expect(page.locator("h1").first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});

test("shop lists the full demo catalogue and filters by category and sort via URL", async ({ page }) => {
  await page.goto("/shop");
  await expect(page.getByRole("list", { name: /products/i }).first().locator("article")).toHaveCount(25);
  await page.goto("/collections/gaming?sort=price-asc");
  await expect(page.locator("article")).toHaveCount(5);
});

test("search returns matches and handles no results", async ({ page }) => {
  await page.goto("/search?q=headphones");
  expect(await page.locator("article").count()).toBeGreaterThan(0);
  await page.goto("/search?q=zzzznothing");
  await expect(page.locator("article")).toHaveCount(0);
});

test("product page has specs, demo notice and unknown slugs 404", async ({ page }) => {
  await page.goto("/products/open-back-studio-headphones");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Open-back studio headphones");
  await expect(page.getByText(/demo/i).first()).toBeVisible();
  expect((await page.goto("/products/does-not-exist"))?.status()).toBe(404);
});

test("cart drawer, quantity and remove", async ({ page }) => {
  await page.goto("/shop");
  await page.getByRole("button", { name: "Add Open-back studio headphones to cart" }).click();
  await expect(page.getByRole("status").filter({ hasText: "added to your preview cart" })).toBeVisible();
  await page.goto("/cart");
  await expect(page.getByText("Open-back studio headphones").first()).toBeVisible();
  await page.getByRole("button", { name: /remove/i }).first().click();
  await expect(page.getByText(/your cart is empty/i).first()).toBeVisible();
});

test("wishlist toggle updates the header count", async ({ page }) => {
  await page.goto("/shop");
  await page.getByRole("button", { name: /wishlist/i }).first().click();
  await expect(page.getByRole("link", { name: /wishlist, 1/i })).toBeVisible();
});

test("login, register and forgot password are clearly demo-only", async ({ page }) => {
  for (const r of ["/login", "/register", "/forgot-password"]) {
    await page.goto(r);
    await expect(page.getByText(/demo screen/i).first()).toBeVisible();
  }
});

test("admin is labelled demo, noindex, and delete needs confirmation", async ({ page }) => {
  await page.goto("/admin/products");
  await expect(page.getByRole("note")).toContainText("DEMO ENVIRONMENT");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await page.getByRole("button", { name: /^Delete Open-back/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Delete this product?");
  await page.getByRole("button", { name: "Delete product" }).click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText("no data was changed");
});

test("admin product form validates and never saves", async ({ page }) => {
  await page.goto("/admin/products/new");
  await page.getByRole("button", { name: /Save product/ }).click();
  await expect(page.locator("p[role=alert]")).toContainText("product name");
  await page.getByLabel("Name").fill("Test item");
  await page.getByLabel("Price (₹)").fill("999");
  await page.getByRole("button", { name: /Save product/ }).click();
  await expect(page.getByRole("status")).toContainText("nothing was saved");
});
