# Third-party notices

APORIA's homepage motion design was informed by two MIT-licensed 21st.dev templates by Kedhareswer
Naidu (Molten Ink, Slab Skate Shop). No source code, shaders, styles or images from them are
included in this repository; the ideas were re-implemented. The licence is reproduced here because
the techniques are credited in `src/components/motion/showcase.tsx`,
`src/components/store/collection-row.tsx` and `src/components/store/cart-feedback.tsx`.

```
MIT License

Copyright (c) 2026 Kedhareswer Naidu

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Product illustrations in this repository are original APORIA artwork.

## React Bits (vendored, two components)

- Project: https://github.com/DavidHDev/react-bits (pinned commit `c58b18c20c0ef0e22a22b01fec3ae2ff59f5d5e3`)
- Licence: MIT + Commons Clause, © 2026 David Haz. Read the full text in the upstream `LICENSE` at the pinned commit. APORIA uses these files as part of an application; it does not sell or redistribute them as a component library.
- Files in `src/vendor/react-bits/`, vendored unmodified with a provenance header:
  - `Waves.tsx` (Backgrounds/Waves): used by `WavesBackdrop`, behind the home hero and the Gadget Match band.
  - `Magnet.tsx` (Animations/Magnet): used by `MagnetCta` on primary calls to action.
- `Waves` is lazy-loaded, mounted only near the viewport, simplified on touch devices and disabled under `prefers-reduced-motion`.
- React Bits `CircularGallery` was evaluated and replaced by a custom Motion carousel (`src/components/store/product-carousel.tsx`); it is no longer vendored.
