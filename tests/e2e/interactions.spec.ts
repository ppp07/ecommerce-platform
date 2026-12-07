import { expect, test } from "@playwright/test";

/** Settle Motion animations before asserting on computed styles. */
const settle = (ms = 1100) => new Promise((r) => setTimeout(r, ms));

test.describe("hero", () => {
  test("headline and product stage are both visible, CTAs sit above the fold on desktop", async ({ page, isMobile }) => {
    await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    await page.goto("/");
    await settle(1800);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("hero-stage")).toBeVisible();
    const vh = page.viewportSize()!.height;
    const stage = await page.getByTestId("hero-stage").boundingBox();
    if (isMobile) {
      // Product composition must begin on the first screen, not be pushed below the copy.
      expect(stage!.y).toBeLessThan(vh);
    } else {
      const cta = await page.getByRole("link", { name: "Browse collections" }).boundingBox();
      expect(cta!.y + cta!.height).toBeLessThanOrEqual(vh);
    }
  });
});

test.describe("navigation", () => {
  test("hover slides a pill under the hovered link (desktop)", async ({ page, isMobile }) => {
    test.skip(isMobile, "desktop navigation");
    await page.goto("/");
    await expect(page.getByTestId("nav-pill")).toHaveCount(0);
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Gaming" }).hover();
    await expect(page.getByTestId("nav-pill")).toHaveCount(1);
  });
});

test.describe("collections", () => {
  test("hovering a row opens its colour reveal and leaving closes it", async ({ page, isMobile }) => {
    test.skip(isMobile, "hover interaction; touch uses scroll position");
    await page.goto("/");
    const section = page.locator("section[aria-labelledby=collections-title]");
    await section.scrollIntoViewIfNeeded();
    const row = section.getByRole("link").nth(1);
    const reveal = row.getByTestId("collection-reveal");
    const radius = () => reveal.evaluate((el) => parseFloat(getComputedStyle(el).clipPath.match(/circle\(([\d.]+)%/)?.[1] ?? "NaN"));
    expect(await radius()).toBe(0);
    await row.hover();
    await settle();
    expect(await radius()).toBeGreaterThan(100);
    await page.mouse.move(5, 5);
    await settle();
    expect(await radius()).toBe(0);
  });

  test("keyboard focus opens the reveal too", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard interaction");
    await page.goto("/");
    const row = page.locator("section[aria-labelledby=collections-title]").getByRole("link").first();
    await row.focus();
    await settle();
    const r = await row.getByTestId("collection-reveal").evaluate((el) => parseFloat(getComputedStyle(el).clipPath.match(/circle\(([\d.]+)%/)?.[1] ?? "0"));
    expect(r).toBeGreaterThan(100);
  });
});

test.describe("product cards", () => {
  test("switch-view toggle swaps to the detail view for touch and keyboard users", async ({ page }) => {
    await page.goto("/");
    const card = page.locator("article").first();
    await card.scrollIntoViewIfNeeded();
    const detail = card.getByTestId("art-detail");
    await expect(detail).toHaveCSS("opacity", "0");
    const toggle = card.getByRole("button", { name: /Switch view of/ });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await settle();
    await expect(detail).toHaveCSS("opacity", "1");
  });

  test("adding to cart updates the count and announces it", async ({ page }) => {
    await page.goto("/");
    const cart = page.getByRole("link", { name: /^Cart, \d+ items?$/ });
    await expect(cart).toHaveAttribute("aria-label", "Cart, 0 items");
    await page.getByRole("button", { name: /^Add Open-back studio headphones to cart/ }).click();
    await expect(cart).toHaveAttribute("aria-label", "Cart, 1 item", { timeout: 4000 });
    await expect(page.getByRole("status")).toContainText("added to your preview cart");
    await expect(page.getByRole("status").getByRole("link", { name: "View cart" })).toBeVisible();
  });
});

test.describe("scroll showcase", () => {
  test("panel grows from an inset card to full bleed with native scrolling", async ({ page }) => {
    await page.goto("/");
    const panel = page.getByTestId("showcase-panel");
    const top = await panel.evaluate((el) => el.closest("section")!.getBoundingClientRect().top + scrollY);
    const vh = page.viewportSize()!.height;
    const clip = () => panel.evaluate((el) => getComputedStyle(el).clipPath);
    await page.evaluate((t) => scrollTo({ top: t, behavior: "instant" }), top);
    await settle(500);
    expect(await clip()).not.toMatch(/^inset\(0(px|%)?\)/); // still an inset card
    await page.evaluate(([t, v]) => scrollTo({ top: t + v * 0.9, behavior: "instant" }), [top, vh]);
    await settle(500);
    const full = await clip();
    expect(full).toMatch(/^inset\(0(px|%)?\)/); // zero inset on every side: full bleed
    // scrolling was never hijacked: the document scrolls natively
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(top);
    await expect(page.getByRole("link", { name: "Explore Desk setup" })).toBeVisible();
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("content is visible and static; showcase is not pinned", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("showcase-panel")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Objects that earn a second look." })).toBeVisible();
    // below-the-fold content is not hidden waiting for a reveal
    await expect(page.getByText("Demo listing")).toHaveCount(4);
    for (const a of await page.locator("article").all()) await expect(a).toHaveCSS("opacity", "1");
  });

  test("cart feedback lands immediately without the flying thumbnail", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /^Add Pocket handheld console to cart/ }).click();
    await expect(page.getByRole("link", { name: "Cart, 1 item" })).toBeVisible({ timeout: 1500 });
  });
});
