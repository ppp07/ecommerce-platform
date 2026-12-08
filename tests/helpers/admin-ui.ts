import type { Page } from "@playwright/test";

export const IMAGE = "/products/10000-mah-slim-power-bank-a.png | Slim power bank, front view";

/** Fills the admin product form through the UI. */
export async function fillProduct(page: Page, v: { name: string; slug: string; sku: string; price: string; compareAt?: string; images?: string; highlights?: string; stock?: string; brand?: string }) {
  await page.getByLabel("Name", { exact: true }).fill(v.name);
  await page.getByLabel("Slug", { exact: true }).fill(v.slug);
  await page.getByLabel("SKU", { exact: true }).fill(v.sku);
  await page.getByLabel("Brand", { exact: true }).fill(v.brand ?? "Testbrand");
  await page.getByLabel("Price (₹)", { exact: true }).fill(v.price);
  if (v.compareAt) await page.getByLabel("Compare-at price (₹)", { exact: true }).fill(v.compareAt);
  await page.getByLabel("Tagline", { exact: true }).fill("A product made by the end-to-end tests");
  await page.getByLabel("Description", { exact: true }).fill("This product exists only while the automated tests run.");
  await page.getByLabel("Highlights", { exact: true }).fill(v.highlights ?? "First\nSecond");
  await page.getByLabel("Specifications", { exact: true }).fill("Weight: 200 g\nColour: Black");
  await page.getByLabel("Image paths and alt text", { exact: true }).fill(v.images ?? IMAGE);
  const stock = page.getByLabel("Opening stock", { exact: true });
  if (await stock.count()) await stock.fill(v.stock ?? "5");
}
