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

test.describe("premium homepage composition", () => {
  test("section order is preserved: hero, showcase, collections, products, then Gadget Match last", async ({ page }) => {
    await page.goto("/");
    const t = await page.evaluate(() => {
      const top = (sel: string) => document.querySelector(sel)?.getBoundingClientRect().top ?? Infinity;
      return [top("#hero-title"), top("[aria-labelledby=showcase-title]"), top("#collections-title"), top("#featured-title"), top("#match-title")];
    });
    expect([...t].sort((x, y) => x - y)).toEqual(t);
    await expect(page.getByRole("heading", { level: 2, name: /Tell us what you need\. We’ll question the options\./ })).toBeAttached();
    await expect(page.getByRole("link", { name: "Open Gadget Match" })).toHaveAttribute("href", "/gadget-match");
  });

  test("hero sits on the dark wave field with ivory type and lime CTA", async ({ page }) => {
    await page.goto("/");
    const hero = page.locator("section[aria-labelledby=hero-title]");
    await expect(hero).toHaveClass(/bg-\[#121212\]/);
    const h1 = await page.locator("#hero-title").evaluate((el) => getComputedStyle(el).color);
    expect(h1).toBe("rgb(245, 242, 233)");
    await expect(page.getByRole("link", { name: "Browse collections" })).toBeVisible();
  });

  test("carousel shows each product once, with labels below uniform tiles", async ({ page }) => {
    await page.goto("/");
    const list = page.getByRole("list", { name: "Picked by Gadget Match" });
    await list.scrollIntoViewIfNeeded();
    const names = await list.locator("li a span.font-display").allTextContents();
    expect(names.length).toBeGreaterThanOrEqual(6);
    expect(new Set(names).size).toBe(names.length);
    const sizes = await list.locator("li > a > span").evaluateAll((els) => els.filter((e) => e.className.includes("aspect-[4/5]")).map((e) => (e as HTMLElement).offsetWidth));
    expect(new Set(sizes).size).toBe(1);
    await page.getByRole("button", { name: "Next products" }).click();
    await expect.poll(() => list.evaluate((el) => el.scrollLeft)).toBeGreaterThan(50);
  });

  test("hero photo is a real image with alt text, not clipped, and the product link works", async ({ page }) => {
    await page.goto("/");
    const stage = page.getByTestId("hero-stage");
    const img = stage.getByRole("img", { name: /headphones/i });
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    const s = await stage.boundingBox();
    const vw = page.viewportSize()!.width;
    expect(s!.x).toBeGreaterThanOrEqual(0);
    expect(s!.x + s!.width).toBeLessThanOrEqual(vw);
    await expect(page.locator("section[aria-labelledby=hero-title]").getByRole("link", { name: /Wireless ANC headphones/ })).toHaveAttribute("href", "/products/wireless-anc-headphones");
  });

  test("all headline lines reveal, including ones that wrap", async ({ page }) => {
    await page.goto("/");
    await page.locator("#match-title").scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator("#match-title > span > span").evaluateAll((els) => els.every((e) => getComputedStyle(e).transform === "none" || new DOMMatrix(getComputedStyle(e).transform).m42 < 1))).toBe(true);
  });
});
