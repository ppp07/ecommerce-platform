# Product image inventory

Final audit after the product visuals sprint. All 25 products have a **unique** procedural 3D render (two angles each, `-a` is the card/PDP lead, `-b` the detail view). Nothing is reused by another product. No photographs and no flat illustrations remain on product cards, PDPs, quick view, cart or the collection pages. Prices are unchanged and every listing keeps its "Demo listing" label.

Type of every image: **3D render** (original procedural GLSL SDF render baked offline by `scripts/render/bake-products.sh`; CGI of generic, unbranded designs, not a photograph).

| ID | Product | Category | Image paths | Reused? | Model and accuracy |
|---|---|---|---|---|---|
| prod_001 | Open-back studio headphones | Audio | `public/products/open-back-studio-headphones-a.png`, `-b.png` | No | Headphones, open-back: slim band, vented walnut-tone cups with grille rings. Yes. Open-back grille and wood-tone cups match the name |
| prod_002 | Wireless ANC headphones | Audio | `public/products/wireless-anc-headphones-a.png`, `-b.png` | No | Headphones, closed ANC: padded band, charcoal cups, lime ring. Yes |
| prod_003 | True wireless earbuds | Audio | `public/products/true-wireless-earbuds-a.png`, `-b.png` | No | Earbuds with charging case, two buds out. Yes |
| prod_004 | Bookshelf Bluetooth speaker | Audio | `public/products/bookshelf-bluetooth-speaker-a.png`, `-b.png` | No | Walnut bookshelf speaker: woofer, tweeter, bass port. Yes |
| prod_005 | USB-C podcast microphone | Audio | `public/products/usb-c-podcast-microphone-a.png`, `-b.png` | No | USB condenser mic on a yoke and weighted base. Yes |
| prod_006 | 75% hot-swap mechanical keyboard | Desk setup | `public/products/75-hot-swap-mechanical-keyboard-a.png`, `-b.png` | No | Full-width 75% layout, charcoal, off-white keycaps, aluminium case. Yes (layout is a stylised 75%, key count is not literal) |
| prod_007 | Compact 65% aluminium keyboard | Desk setup | `public/products/compact-65-aluminium-keyboard-a.png`, `-b.png` | No | Narrower 65% board in ivory aluminium with coral accent keys. Yes (stylised layout) |
| prod_008 | Ergonomic wireless mouse | Desk setup | `public/products/ergonomic-wireless-mouse-a.png`, `-b.png` | No | Sculpted right-hand ergonomic mouse with thumb rest and wheel. Yes |
| prod_009 | Articulating desk lamp | Desk setup | `public/products/articulating-desk-lamp-a.png`, `-b.png` | No | Two-arm articulating lamp, round base, lime joint. Yes (replaces the old Unsplash stock photo of a different lamp) |
| prod_010 | LED monitor light bar | Desk setup | `public/products/led-monitor-light-bar-a.png`, `-b.png` | No | Slim light bar on a monitor-top clip, lit strip. Yes |
| prod_011 | Pocket handheld console | Gaming | `public/products/pocket-handheld-console-a.png`, `-b.png` | No | Landscape handheld, gradient screen, D-pad, sticks, face buttons. Yes |
| prod_012 | Retro-style handheld | Gaming | `public/products/retro-style-handheld-a.png`, `-b.png` | No | Portrait ivory retro handheld, grey screen, cross D-pad. Yes |
| prod_013 | Wireless game controller | Gaming | `public/products/wireless-game-controller-a.png`, `-b.png` | No | Twin-grip pad with sticks, D-pad, four face buttons. Yes |
| prod_014 | Arcade fight pad | Gaming | `public/products/arcade-fight-pad-a.png`, `-b.png` | No | Flat arcade stick: ball-top joystick and eight buttons. Yes |
| prod_015 | Gaming headset | Gaming | `public/products/gaming-headset-a.png`, `-b.png` | No | Over-ear headset with boom mic and coral mic tip. Yes |
| prod_016 | Instant film camera | Photography | `public/products/instant-film-camera-a.png`, `-b.png` | No | Boxy two-tone instant camera with large front lens. Yes |
| prod_017 | Compact mirrorless camera | Photography | `public/products/compact-mirrorless-camera-a.png`, `-b.png` | No | Compact body, hand grip, mode dial, kit zoom lens. Yes |
| prod_018 | 50 mm f/1.8 prime lens | Photography | `public/products/50mm-prime-lens-a.png`, `-b.png` | No | Long prime barrel with ribbed focus ring, lime mount ring. Yes |
| prod_019 | 35 mm f/2 wide lens | Photography | `public/products/35mm-wide-lens-a.png`, `-b.png` | No | Short, wide pancake-style barrel, ivory/charcoal. Yes |
| prod_020 | Pocket action camera | Photography | `public/products/pocket-action-camera-a.png`, `-b.png` | No | Cube action camera with lens, small screen and folding mount feet. Yes |
| prod_021 | 20,000 mAh power bank | Everyday tech | `public/products/20000-mah-power-bank-a.png`, `-b.png` | No | Tall charcoal block, lime band, display window. Yes |
| prod_022 | 10,000 mAh slim power bank | Everyday tech | `public/products/10000-mah-slim-power-bank-a.png`, `-b.png` | No | Thin ivory slab, four LED dots, leaning pose. Yes |
| prod_023 | 65 W GaN wall charger | Everyday tech | `public/products/65w-gan-charger-a.png`, `-b.png` | No | Compact cube, two USB-C ports on top, fold-out prongs at the back. Yes |
| prod_024 | Smart fitness band | Everyday tech | `public/products/smart-fitness-band-a.png`, `-b.png` | No | Coral silicone band with charcoal sensor pod. Yes (shown as a band, not a watch face) |
| prod_025 | Magnetic wireless charger | Everyday tech | `public/products/magnetic-wireless-charger-a.png`, `-b.png` | No | Round ivory puck with ring and attached cable. Yes |

## Before this sprint

- 17 of 25 products shared a per-kind render (headphones x3, keyboards x2, handhelds x2, cameras x3, lenses x2, power banks x2, chargers x2).
- 7 products used flat SVG illustrations (earbuds, microphone, mouse, light bar, two controllers, band) and one used an Unsplash lamp photo that did not match the product.
- Also replaced: the collection-page header illustration, the sign-in/sign-up panel illustration and the add-to-cart fly animation, which still drew SVG art.

## Genuine variants sharing one model family

Only real variants share geometry, each with distinct proportions or colours: headphones (open-back / ANC / gaming headset), keyboards (75% / 65%), lenses (50 mm / 35 mm), power banks (20,000 mAh / 10,000 mAh slim).

## Limitations

- These are stylised CGI, not photoreal campaign imagery; fine details (key legends, ports, textures) are simplified.
- Source images are 1000 px PNGs (about 15 MB in total); `next/image` serves resized WebP/AVIF.
- Per-kind renders in `public/renders/` still power the homepage hero, showcase, carousel fallbacks and Gadget Match.
