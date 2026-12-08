import { existsSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { PRODUCT_RENDER_SLUGS } from "../../src/lib/renders";

test.describe("catalogue visuals", () => {
  test("every product has two baked renders on disk", () => {
    expect(PRODUCT_RENDER_SLUGS.size).toBe(25);
    for (const slug of PRODUCT_RENDER_SLUGS) {
      for (const v of ["a", "b"]) expect(existsSync(join(process.cwd(), "public/products", `${slug}-${v}.png`)), `${slug}-${v}`).toBe(true);
    }
  });

  test("shop shows 25 distinct, loaded product images", async ({ page }) => {
    await page.goto("/shop");
    const imgs = page.locator('main img[alt^="3D render of"]');
    await expect(imgs).toHaveCount(25);
    await page.evaluate(async () => {
      for (const i of document.querySelectorAll<HTMLImageElement>("main img")) i.loading = "eager";
      window.scrollTo(0, document.body.scrollHeight);
    });
    await expect.poll(async () => imgs.evaluateAll((els) => els.filter((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0).length), { timeout: 20000 }).toBe(25);
    const srcs = await imgs.evaluateAll((els) => els.map((e) => decodeURIComponent(new URL((e as HTMLImageElement).currentSrc).searchParams.get("url") ?? "")));
    expect(new Set(srcs).size).toBe(25);
    for (const s of srcs) expect(s).toMatch(/^\/products\/.+-a\.png$/);
  });
});
