// Usage: node scripts/render/render-products.mjs <scene:int> <view:rad> <size> <spp> <out.png>
// Bakes a procedural 3D studio render to a transparent PNG using headless Chromium (software GL).
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { FRAG } from "./scene.glsl.mjs";

const VAR = +(process.env.VAR ?? 0); const CAM = (process.env.CAM ?? "0,0,0,0").split(",").map(Number);
const [scene = "0", view = "0.5", size = "512", spp = "2", out = "/tmp/render.png"] = process.argv.slice(2);
const W = +size, H = +size, TILE = 128;
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-gpu-watchdog"] });
const page = await browser.newPage();
await page.setContent("<canvas id=c></canvas>");
const t0 = Date.now();
const dataUrl = await page.evaluate(async ({ FRAG, W, H, TILE, scene, view, spp, VAR, CAM }) => {
  const c = document.getElementById("c"); c.width = W; c.height = H;
  const gl = c.getContext("webgl2", { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true });
  if (!gl) throw new Error("no webgl2");
  const mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
  const pr = gl.createProgram();
  gl.attachShader(pr, mk(gl.VERTEX_SHADER, `#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`));
  gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.uniform2f(gl.getUniformLocation(pr, "uRes"), W, H);
  gl.uniform1i(gl.getUniformLocation(pr, "uScene"), scene);
  gl.uniform1f(gl.getUniformLocation(pr, "uView"), view);
  gl.uniform1i(gl.getUniformLocation(pr, "uSpp"), spp);
  gl.uniform1i(gl.getUniformLocation(pr, "uVar"), VAR);
  gl.uniform4f(gl.getUniformLocation(pr, "uCam"), CAM[0], CAM[1], CAM[2], CAM[3]);
  const uTile = gl.getUniformLocation(pr, "uTileO");
  gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.SCISSOR_TEST);
  for (let y = 0; y < H; y += TILE) for (let x = 0; x < W; x += TILE) {
    gl.scissor(x, y, TILE, TILE); gl.uniform2f(uTile, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.finish();
    await new Promise((r) => setTimeout(r, 0));
  }
  return c.toDataURL("image/png");
}, { FRAG, W, H, TILE, scene: +scene, view: +view, spp: +spp, VAR, CAM });
writeFileSync(out, Buffer.from(dataUrl.split(",")[1], "base64"));
console.log(`rendered ${out} ${W}x${H} spp${spp}^2 in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
await browser.close();

// Software GL occasionally returns an empty frame on alternate launches; retry automatically.
import { statSync } from "node:fs";
import { spawnSync } from "node:child_process";
if (statSync(out).size < 100000 && !process.env.RENDER_RETRY) {
  for (let i = 0; i < 3 && statSync(out).size < 100000; i++) spawnSync(process.execPath, process.argv.slice(1), { stdio: "inherit", env: { ...process.env, RENDER_RETRY: "1" } });
}
