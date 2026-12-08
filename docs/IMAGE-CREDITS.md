# Image sources and licensing

## Product visuals: original procedural 3D renders
No image-generation tool, Higgsfield connection or 3D application was available in the build environment (verified: no generator tools, no Blender or similar installed, Three.js deliberately not installed). Instead the repo contains its own renderer:

- `scripts/render/scene.glsl.mjs`: a GLSL signed-distance-field raymarcher with a softbox studio environment, soft shadows, ambient occlusion, a reflection bounce and a reflective shadow-catcher floor. Scenes: headphones, keyboard, handheld console, instant camera, power bank, speaker, camera lens, charger.
- `scripts/render/render-products.mjs`: bakes a scene to a transparent PNG using headless Chromium with software WebGL. Run once, offline. **No 3D library or WebGL ships to the browser for these images**; they are plain `next/image` PNGs.
- Output: `public/renders/<kind>-a.png` and `-b.png` (two camera angles) and `hero-headphones.png`.

These are original to this repository (no third-party assets, no template assets), so there is no external licence. **They are procedural CGI of generic products, not photographs and not photorealistic campaign imagery**; the modelling is simple geometry. They depict generic, unbranded objects, not the fictional demo listings' actual products.

Regenerate the per-kind renders (home hero, showcase, carousel fallbacks): `node scripts/render/render-products.mjs <scene> <cameraAngleRadians> <px> <spp> <out.png>`. Env `VAR=<n>` selects a model variant, `CAM=dist,height,targetY,focal` overrides the camera. Preview helpers: `scripts/render/preview.mjs`, `scripts/render/sheet.mjs`. Software WebGL occasionally returns an empty frame; the script retries automatically.

## Per-product renders (`public/products/`)
Every one of the 25 catalogue products has its own model, baked at two angles (`<slug>-a.png`, `<slug>-b.png`, 1000px, transparent) by `scripts/render/bake-products.sh` (add a slug fragment to rebake one). Scene/variant per product is listed in that script; the inventory is in `docs/PRODUCT-IMAGE-INVENTORY.md`. These are original procedural CGI of generic, unbranded designs, not photographs and not manufacturer assets. Only genuine variants share a scene (headphones: open-back / ANC / gaming headset; keyboard 75% / 65%; lens 50 mm / 35 mm; power bank 20,000 / 10,000 mAh).

The Unsplash desk-lamp photograph was removed; there are no third-party images left in the catalogue.

## Replacing renders with real photography
Add licensed or self-shot files under `public/photography/` and set `Product.images` in `src/modules/catalog/products.ts`; `ProductVisual` prefers `images`, then the per-product render in `public/products/`, then a per-kind render, then the SVG art.
Shot brief for photography: dark charcoal seamless, soft key light upper left, rim light, 4:5 portrait for cards and 1:1 for the hero, unbranded products with no logos or text, contact shadow, second detail angle per product.
