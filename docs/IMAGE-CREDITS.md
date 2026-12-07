# Image sources and licensing

## Product visuals: original procedural 3D renders
No image-generation tool, Higgsfield connection or 3D application was available in the build environment (verified: no generator tools, no Blender or similar installed, Three.js deliberately not installed). Instead the repo contains its own renderer:

- `scripts/render/scene.glsl.mjs`: a GLSL signed-distance-field raymarcher with a softbox studio environment, soft shadows, ambient occlusion, a reflection bounce and a reflective shadow-catcher floor. Scenes: headphones, keyboard, handheld console, instant camera, power bank, speaker, camera lens, charger.
- `scripts/render/render-products.mjs`: bakes a scene to a transparent PNG using headless Chromium with software WebGL. Run once, offline. **No 3D library or WebGL ships to the browser for these images**; they are plain `next/image` PNGs.
- Output: `public/renders/<kind>-a.png` and `-b.png` (two camera angles) and `hero-headphones.png`.

These are original to this repository (no third-party assets, no template assets), so there is no external licence. **They are procedural CGI of generic products, not photographs and not photorealistic campaign imagery**; the modelling is simple geometry. They depict generic, unbranded objects, not the fictional demo listings' actual products.

Regenerate: `node scripts/render/render-products.mjs <scene> <cameraAngleRadians> <px> <spp> <out.png>` (scene 0 headphones, 1 keyboard, 2 handheld, 3 camera, 4 power bank, 5 speaker, 7 lens, 8 charger; `spp` is the sample grid, 3 means 9 samples). Preview helpers: `scripts/render/preview.mjs`, `scripts/render/sheet.mjs`. Software WebGL occasionally returns an empty frame; the script retries automatically.

Kinds with no render yet (still the older SVG art): earbuds, microphone, mouse (a first attempt looked too blocky to ship), watch, controller. Scene 6 (mouse) exists in the shader but is not used.

## The one photograph still in use
| File | Used for | Source | Creator | Licence |
|---|---|---|---|---|
| `public/photography/desk-lamp-render.jpg` | "Articulating desk lamp" listing | https://unsplash.com/photos/MSUXmdgq8nc | ObjectType RAW | Unsplash License (free commercial use, attribution optional, given anyway) |

Visually inspected: no logos. It is a stand-in; it shows a generic lamp, not the listed product. It is a 3D render in a different lighting style from the rest, and should be replaced with a matching render or the client's photography.

Earlier in this sprint, Unsplash photographs of headphones (Jason Leung) and a keyboard macro (Ritupon Baishya) were used and then **removed** in favour of the renders. Other Unsplash candidates (Zenit-E and FED cameras, a red-lit headset, console controllers) were rejected for visible brand marks.

## Replacing renders with real photography
Add licensed or self-shot files under `public/photography/` and set `Product.images` in `src/modules/catalog/products.ts`; `ProductVisual` prefers `images`, then a render for the kind, then the SVG art.
Shot brief for photography: dark charcoal seamless, soft key light upper left, rim light, 4:5 portrait for cards and 1:1 for the hero, unbranded products with no logos or text, contact shadow, second detail angle per product.
