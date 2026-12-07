// node scripts/render/preview.mjs in.png out.png [bg]
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const [inp, out, bg = "#141414"] = process.argv.slice(2);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 900, height: 900 } });
await p.setContent(`<body style="margin:0;background:${bg}"><img style="width:900px;height:900px;object-fit:contain" src="data:image/png;base64,${readFileSync(inp).toString("base64")}">`);
await p.screenshot({ path: out }); await b.close();
