# APORIA design system (v0)

**Direction:** premium independent technology retailer. Expressive on the homepage and
collection headers (oversized type, bold colour tiles), disciplined everywhere shopping happens
(catalogue, product, cart, checkout).

## Colour
| Token | Hex | Use |
|---|---|---|
| ivory | `#F5F2E9` | Page background |
| sand | `#E9E4D4` | Hover surfaces, secondary tiles |
| ink | `#171717` | Text, primary buttons, dark bands |
| lime | `#E7F044` | Accent fill, highlight. Ink text only |
| coral | `#E56A4C` | Fills and graphics only (2.9:1 on ivory) |
| coral-deep | `#B2432A` | Coral-coloured text (5.0:1 on ivory) |
| mute | `#5C5A52` | Secondary text (6.2:1 on ivory) |

Verified ratios: ink/ivory 16.0, ink/lime 14.5, ink/coral 5.6, ivory/ink 16.0. Accent colours are
used sparingly: one dominant tile per view, never as body text colour on ivory.

## Typography (`next/font`, self-hosted)
- **Display:** Bricolage Grotesque (variable, width axis), heavy and condensed for headings.
- **Body:** Geist.
- **Technical:** Geist Mono for specs, SKUs, prices (`.spec`, `.tnum`).
- Classes: `.display-xl` hero, `.display-lg` section, `.display-md` sub-section.

## Layout
`.container-page` (80rem) and `.container-wide` (90rem) with equal fluid gutters
(`clamp(1rem, 4vw, 2.5rem)`). 4 px spacing base (Tailwind default). Radii: cards 6 px, tiles
12 px, controls pill.

## Components
- **Button:** pill, min 44 px target, variants primary / accent / outline / ghost / inverse / link.
  Hover steps colour, press nudges 1 px. No scale or tilt.
- **Navigation:** sticky header, five collections plus Gadget Match, cart count, full-screen
  mobile menu (focus-trapped). Skip link first.
- **Product card:** one link per card; tinted tile, mono spec line, INR price; "Demo listing"
  badge until real inventory. Hover lifts the product 4 px on hover-capable devices only.
- **Cart feedback (planned, from Slab Skate Shop's pattern):** count change in header + toast
  with a Checkout action when an item is added.

## Motion
Policy: Motion for React only (GSAP not installed; see `VISUAL-REFERENCE-MAPPING.md`). Global
`MotionConfig reducedMotion="user"`; components also render static layouts under reduced motion
(no pinned showcase, no hidden reveals).
- **Hero:** masked headline lines + product layers settle in once; pointer parallax for mouse/pen only. Transform-only.
- **Scroll:** `Reveal` for below-the-fold blocks (once); `Showcase` pinned panel driven by `useScroll`. Native scrolling, no hijacking.
- **Hover/touch/keyboard parity:** collection colour reveal (hover, focus, or scroll-centred on touch); product views (hover, or the Switch view button).
- **Feedback:** cart thumbnail flight, rolling count, `role="status"` toast.
- **Navigation:** sliding hover pill; staggered mobile menu.
- Animate transform/opacity/clip-path only; no perpetual loops; no blocking splash.

## Accessibility and performance
WCAG 2.2 AA target; axe checks run in Playwright on every route. Visible focus ring (ink, lime on
dark). Semantic landmarks, one h1 per page. Fonts via `next/font`; no remote images; illustrations
are inline SVG until licensed photography is sourced.

## Open items
Licensed or self-shot product photography (current art is original illustration); final font review; dark-surface tokens for checkout;
icon set decision beyond lucide.
