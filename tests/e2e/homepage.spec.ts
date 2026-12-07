import { expect, test } from "@playwright/test";

test.describe("homepage", () => {
  test("renders the APORIA brand, tagline and demo disclaimer", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/APORIA/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Never stop questioning the ordinary.",
    );
    await expect(page.getByText("Demonstration catalogue").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "APORIA, home" }).first()).toBeVisible();
  });

  test("shows five collections and demo-labelled products with INR prices", async ({ page }) => {
    await page.goto("/");
    const collections = page.getByRole("heading", { name: "Five ways in" }).locator("xpath=ancestor::section");
    await expect(collections.getByRole("link")).toHaveCount(5);
    await expect(page.getByText("Demo listing")).toHaveCount(4);
    await expect(page.getByText(/₹[\d,]+/).first()).toBeVisible();
  });

  test("has no horizontal overflow", async ({ page }) => {
    await page.goto("/");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("skip link is the first focus target", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard focus order is a desktop concern");
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  });

  test("collection routes resolve and unknown ones 404", async ({ page }) => {
    await page.goto("/collections/desk-setup");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Desk setup");
    const res = await page.goto("/collections/nope");
    expect(res?.status()).toBe(404);
  });

  test("mobile menu opens and lists collections", async ({ page, isMobile }) => {
    test.skip(!isMobile, "mobile-only control");
    await page.goto("/");
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("dialog").getByRole("link", { name: "Gaming" })).toBeVisible();
  });
});
