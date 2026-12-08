// node scripts/capture-catalogue.mjs [baseUrl]  -> docs/screenshots/catalogue/
// Scroll-reveal cards only render once in view, so each page is captured as viewport slices.
import { chromium } from "@playwright/test";
const base = process.argv[2] ?? "http://localhost:3102";
const out = "docs/screenshots/catalogue";
const routes = ["shop", "collections/audio", "collections/desk-setup", "collections/gaming", "collections/photography", "collections/everyday-tech"];
const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const [name, vp] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]]) {
  const ctx = await b.newContext({ viewport: vp });
  const p = await ctx.newPage();
  for (const r of routes) {
    await p.goto(`${base}/${r}`, { waitUntil: "networkidle" });
    const h = await p.evaluate(() => document.documentElement.scrollHeight);
    let n = 0;
    for (let y = 0; y < h - 200; y += vp.height - 100) {
      await p.evaluate((yy) => window.scrollTo(0, yy), y);
      await p.waitForTimeout(900);
      n++;
      if (r === "shop" || n <= 4) await p.screenshot({ path: `${out}/${r.replace("/", "-")}-${name}-${n}.png` });
    }
    const bad = await p.evaluate(() => [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.currentSrc));
    const ov = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    console.log(name, r, "slices:", n, "broken:", bad.length, "overflow:", ov);
  }
  await p.goto(`${base}/products/compact-mirrorless-camera`, { waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}/pdp-${name}.png` });
  await ctx.close();
}
await b.close();
