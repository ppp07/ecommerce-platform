// Captures key routes at 1440/1280/768/390 against a running production server.
// Usage: node scripts/capture-screenshots.mjs http://localhost:3102
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:3102";
const widths = [[1440, 900], [1280, 800], [768, 1024], [390, 844]];
const routes = { home: "/", shop: "/shop", collection: "/collections/audio", product: "/products/open-back-studio-headphones", cart: "/cart", login: "/login", account: "/account/orders", "gadget-match": "/gadget-match", "admin-overview": "/admin", "admin-products": "/admin/products", "admin-edit": "/admin/products/prod_001/edit", "admin-orders": "/admin/orders/ord_0001" };

const browser = await chromium.launch();
for (const [w, h] of widths) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  for (const [name, path] of Object.entries(routes)) {
    await page.goto(base + path, { waitUntil: "load" });
    await page.waitForTimeout(1600);
    await page.screenshot({ path: `docs/screenshots/sprint-21-5/${name}-${w}.png`, fullPage: name !== "home" });
    if (name === "home") await page.screenshot({ path: `docs/screenshots/sprint-21-5/home-fold-${w}.png` });
  }
  await ctx.close();
}
await browser.close();
