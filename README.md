# APORIA

> Never stop questioning the ordinary.

A curated technology and lifestyle gadget store for India: audio, desk setup, gaming,
photography and everyday tech. INR pricing, India-first assumptions, architecture ready for
international expansion.

**Status:** Foundation milestone (Day 21). The shell, design system and a branded homepage exist.
Catalogue, cart, checkout, accounts, admin and Gadget Match are planned, not built.
All products shown are **demonstration listings, not real inventory**. APORIA is not an
authorised reseller of any brand. The name is provisional until domain, trademark and
social-handle checks are done.

## Stack

| | |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript (strict) |
| Styling | Tailwind CSS 4 with design tokens in `src/app/globals.css`, shadcn/ui (Base UI), selectively |
| Motion | Motion for React (GSAP deferred until a page needs it) |
| Quality | ESLint 9, `tsc`, Playwright (+ axe accessibility checks) |
| Tooling | pnpm via Corepack (version pinned in `package.json`) |

## Run it

```bash
corepack enable pnpm          # once; pnpm version is pinned by "packageManager"
pnpm install
cp .env.example .env.local    # optional for now
pnpm dev                      # http://localhost:3000
```

| Command | Purpose |
|---|---|
| `pnpm dev` | Development server |
| `pnpm build` / `pnpm start` | Production build / serve it |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | Generate route types, then `tsc --noEmit` |
| `pnpm test:e2e` | Playwright against a production build (first run: `pnpm exec playwright install chromium`) |
| `pnpm check` | lint + typecheck + build |

Requires Node 20.9+ (developed on 22).

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): structure, module boundaries, future decisions
- [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md): tokens, type, components, motion, accessibility
- [`docs/DATA-ARCHITECTURE.md`](docs/DATA-ARCHITECTURE.md): prepared cart/wishlist sync, order snapshots, sessions, admin audit (nothing implemented yet)
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): GitHub and Vercel steps, environment variables

## Demo scope

Customer routes, `/account/*` and `/admin/*` are demonstration UI over sample data. There is no authentication, database or payment. **`/admin` must be protected server-side before any real deployment.** Product visuals are original generated renders, not photographs (see `docs/DATA-ARCHITECTURE.md`, Imagery).

## Design references

Two MIT-licensed 21st.dev templates (Molten Ink, Slab Skate Shop by Kedhareswer Naidu) were
studied for composition and shopping-interaction patterns. No template code, images or assets
are included here. If any is adapted later, its MIT notice must be preserved.
