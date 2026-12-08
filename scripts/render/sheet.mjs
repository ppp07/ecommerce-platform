// node scripts/render/sheet.mjs out.png in1.png in2.png ...  (contact sheet on charcoal)
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const [out, ...ins] = process.argv.slice(2);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1500, height: 520 * Math.ceil(ins.length / 3) } });
await p.setContent(`<body style="margin:0;background:#141414;display:grid;grid-template-columns:repeat(3,500px)">${ins.map((f) => `<img style="width:500px;height:520px;object-fit:contain" src="data:image/png;base64,${readFileSync(f).toString("base64")}">`).join("")}`);
await p.screenshot({ path: out }); await b.close();
