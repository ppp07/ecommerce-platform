# Image sources and licensing

No image-generation tool, Higgsfield connection or 3D renderer was available in the build environment, so photography was **sourced** (not generated). Nothing is hot-linked; files are stored in `public/photography/`. No template (Molten Ink / Slab) images are used.

| File | Used for | Source | Creator | Licence |
|---|---|---|---|---|
| `headphones-studio.jpg` | Hero, "Wireless ANC headphones" listing, Gadget Match | https://unsplash.com/photos/xR4JHzr69Og | Jason Leung | Unsplash License |
| `keyboard-macro.jpg` | "75% hot-swap mechanical keyboard" listing, Gadget Match | https://unsplash.com/photos/sYhbzcEMFT4 | Ritupon Baishya | Unsplash License |
| `desk-lamp-render.jpg` | "Articulating desk lamp" listing, Gadget Match | https://unsplash.com/photos/MSUXmdgq8nc | ObjectType RAW | Unsplash License |

Unsplash License: free for commercial use, attribution not required (given anyway); the photos may not be resold unmodified or compiled into a competing image service. It does not address identifiable products, so each image was **visually inspected: no legible logos or brand marks**.

## These are stand-ins
The photographs show generic products, **not** the fictional demo listings they are attached to (the listings are placeholders, not real or authorised products). The hero labels its photo "Stand-in studio photo". Replace them with the client's own photography before launch.

## Rejected after inspection
Zenit-E camera (legible brand and Olympic marks), FED-5B camera (brand marks), red-lit headphones (partial manufacturer logo), and branded console controllers (Sony / Microsoft). No verified unbranded photograph was found for **Gaming, Photography or Everyday tech**; those listings still use the original SVG renders.

## Asset brief for the missing photography (generation or commissioned shoot)
Dark charcoal seamless, one soft key light from upper left, a rim light, 4:5 portrait for cards plus 3:2 for the hero, plain unbranded products with no logos or text, realistic materials (anodised aluminium, matte plastic, glass, fabric), a contact shadow, and a second detail angle per product. Needed: handheld console, controller, instant camera, lens, power bank, charger, smartwatch, speaker, microphone, earbuds, mouse.
Drop files into `public/photography/` and add them to `Product.images` in `src/modules/catalog/products.ts`; `ProductVisual` picks them up automatically.
