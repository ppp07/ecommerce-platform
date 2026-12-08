// node scripts/capture-cinematic.mjs http://localhost:3102  -> docs/screenshots/cinematic/
import { chromium } from "@playwright/test";
const base = process.argv[2] ?? "http://localhost:3102";
const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const [w, h] of [[1440, 900], [1280, 800], [768, 1024], [390, 844]]) {
  const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 800, isMobile: w < 800 });
  const p = await c.newPage();
  await p.goto(base + "/"); await p.waitForTimeout(3000);
  await p.screenshot({ path: `docs/screenshots/cinematic/1-hero-${w}.png` });
  const to = async (sel, name, off = 0, wait = 2200) => {
    await p.evaluate(([s, o]) => { const el = document.querySelector(s); window.scrollTo({ top: el.getBoundingClientRect().top + scrollY + o, behavior: "instant" }); }, [sel, off]);
    await p.waitForTimeout(wait); await p.screenshot({ path: `docs/screenshots/cinematic/${name}-${w}.png` });
  };
  await to("#hero-title", "2-transition", 420, 1500);
  await to("[aria-labelledby=showcase-title]", "3-showcase", 700, 2000);
  await to("#collections-title", "4-collections", -40);
  await to("#featured-title", "5-products", -40);
  await to("#match-title", "6-gadget-match", -60, 3000);
  await to("[aria-label='Picked by Gadget Match']", "7-carousel", -240, 2500);
  console.log(w, "overflow", await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
  await c.close();
}
await b.close();
