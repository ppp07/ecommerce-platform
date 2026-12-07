# Template reference mapping (Day 21.5)

Both references were re-inspected from source (verified byte-identical to the original archives in
`~/Downloads`; the two Molten Ink archives are identical duplicates). Both are MIT, © 2026
Kedhareswer Naidu. **No template code, CSS, shaders or images are copied.** Techniques were
re-implemented with Motion and original artwork. Attribution comments mark the three files where
an idea is adapted. See `THIRD-PARTY-NOTICES.md`.

## Molten Ink (`molten-ink-template.tsx`, 966 lines, React + hand-written WebGL + rAF)
| Technique found in source | What it does there | APORIA translation | Implemented with |
|---|---|---|---|
| Showreel: `.mit-reel` 200svh + sticky pin; `clip-path: inset()` driven by `easeInOut(-top/0.7vh)`; image scale 1.14→1.04 | Panel grows from inset card to full bleed on scroll | `Showcase` (`components/motion/showcase.tsx`): pinned panel grows to full bleed; product tiles fly in at different speeds | Motion `useScroll` + `useTransform` (no rAF loop, no layout reads) |
| Manifesto lines: per-line `translateY(105%→0)` masks, staggered | Headline lines rise out of a mask | `MaskLines` used for the hero h1, section headings, Gadget Match and footer sign-off | Motion `initial/animate` and `whileInView` |
| Hero: oversized wordmark + floating transparent gadget over a colour field | Expressive first screen | `HeroStage`: lime field with headphones breaking out of its top edge, keyboard and camera tiles at other depths | Motion springs, pointer parallax (mouse/pen only) |
| Work grid: WebGL blob uncovers a colour tile behind each item | Colour reveal following the pointer | `CollectionRow`: tile colour opens as a circle from the pointer's entry point and closes toward its exit | Motion `animate` + `useMotionTemplate` on `clip-path` (2D, no WebGL) |
| Footer: giant sign-off | Editorial close | `FooterSignoff`: tagline lines + giant APORIA wordmark rising per letter | Motion `whileInView` |
| Loader, WebGL metaball ink, pointer ink trail, curved manifesto edge | Spectacle | **Not adopted**: blocking loader and custom WebGL conflict with the brief and mid-range Android performance | n/a |

## Slab Skate Shop (`slab-skate-shop-template.tsx`, 1,776 lines, React, CSS-in-JS strings)
| Technique found in source | APORIA translation | Implemented with |
|---|---|---|
| Fly-to-cart: thumbnail `animate()`s from button to nav cart; count rolls; toast | `CartFeedbackProvider` / `CartButton` (`components/store/cart-feedback.tsx`): flying thumbnail, rolling count, `role="status"` toast with "View cart". **Feedback only, not a cart** | Motion `AnimatePresence`, transform-only |
| Toast offering **Checkout →** | Toast links to `/cart` (checkout does not exist yet) | same |
| Sections fade up from blur via IntersectionObserver with stagger delays | `Reveal` for below-the-fold content (opacity + 28px, no blur, once); static under reduced motion | Motion `whileInView` |
| `(hover:hover)` gating of hover-only effects | Product-card hover swap is hover-only for mouse; touch/keyboard get an explicit "Switch view" button | Motion `whileHover` (ignores touch) + button |
| Product card: art, name, price tabular numerals, add button | `ProductCard`: tinted tile, two product views, mono specs, INR price, Add | Motion variants |
| Nav turns solid on scroll | Header is solid ivory (blur removed: it looked muddy over the dark showcase) | CSS |
| Camera-zoom wall, split-flap board, kickflip button, in-page checkout drawer | **Not adopted**: skate-specific theatre; real checkout will be routed and server-validated | n/a |

## Is GSAP necessary? No.
Everything above (scroll-linked clip-path and transforms, masks, springs, pointer parallax,
presence, layout pill) is covered by Motion. GSAP would only earn its weight for timeline-driven
sequencing across many elements or pinned multi-step scenes; neither is planned. **GSAP is not
installed.** Revisit if a future page needs a scrubbed multi-element timeline.

## Components modified or added
Added: `HeroStage`, `Showcase`, `Reveal`/`MaskLines`, `CollectionRow`, `MatchStage`, `FooterSignoff`,
`NavLinks`, `CartFeedbackProvider`/`CartButton`, `Providers`. Rewritten: `ProductArt` (two views, accent
colour), `ProductCard`, `SiteHeader`, `SiteFooter`, `MobileNav` (staggered links), homepage. Removed:
`HeroEntrance`.

## Imagery limitation
No licensed product photography could be sourced confidently inside this session (no verified
licence/provenance, no photographer credits to attribute). The homepage uses **original APORIA
illustrations** (inline SVG, two views per product). They are placeholders; replace with licensed or
self-shot photography before launch.
