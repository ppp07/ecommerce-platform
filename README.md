# APORIA

> Never stop questioning the ordinary.

A curated technology and lifestyle gadget store for India: audio, desk setup, gaming,
photography and everyday tech. INR pricing, India-first assumptions, architecture ready for
international expansion.

**Status:** Foundation milestone (Day 21). The shell, design system and a branded homepage exist.
Catalogue, cart, checkout, accounts, admin and Gadget Match are planned, not built.
All products shown are **demonstration listings, not real inventory**. APORIA is not an
authorised reseller of any brand. The name is provisional until domain, trademark and
social-handle checks are done.This website is mainly for frontend demonstration.

## Stack

| | |
|---|---|
| Framework | Next.js 16 (App Router), React 19 and
TypeScript (strict) |
| Styling | Tailwind CSS 4 with design tokens in `src/app/globals.css`, shadcn/ui (Base UI), selectively |
| Motion | Motion for React (GSAP deferred until a page needs it) |
| Data | Neon PostgreSQL + Prisma 7 (catalogue only), see `docs/DATABASE.md` |
| Quality | ESLint 9, `tsc`, Playwright (+ axe accessibility checks) |
| Tooling | pnpm via Corepack (version pinned in `package.json`) |

## Run it

```bash
corepack enable pnpm          # once; pnpm version is pinned by "packageManager"
pnpm install
cp .env.example .env.local    # optional in development: without DATABASE_URL the catalogue uses the static seed data (production requires it; the build needs none)
pnpm dev                      # http://localhost:3000
```

| Command | Purpose |
|---|---|
| `pnpm dev` | Development server |
| `pnpm build` / `pnpm start` | Production build / serve it |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | Generate route types, then `tsc --noEmit` |
| `pnpm test:e2e` | Storefront Playwright tests against a production build (first run: `pnpm exec playwright install chromium`) |
| `pnpm test:journeys` | Stateful journeys against the database: auth, admin, cart, checkout, security |
| `pnpm check` | lint + typecheck + build |
| `pnpm db:migrate` / `pnpm db:seed` / `pnpm test:db` | Migrate, seed and test the Neon **dev** branch (guarded; see `docs/DATABASE.md`) |

Requires Node 20.9+ (developed on 22).

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): structure, module boundaries, future decisions
- [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md): tokens, type, components, motion, accessibility
- [`docs/DATA-ARCHITECTURE.md`](docs/DATA-ARCHITECTURE.md): the original design notes for cart/wishlist sync, order snapshots, sessions and admin audit (now implemented; see the module docs below)
- [`docs/DATABASE.md`](docs/DATABASE.md): Neon + Prisma catalogue schema, local setup, migrations, seeding, branch/expiry strategy
- [`docs/AUTH.md`](docs/AUTH.md), [`docs/ADMIN.md`](docs/ADMIN.md), [`docs/SHOPPING.md`](docs/SHOPPING.md), [`docs/ORDERS.md`](docs/ORDERS.md): accounts, admin console, persistent cart/wishlist, test checkout and orders
- [`docs/EMAIL.md`](docs/EMAIL.md): how email verification works, the local development inbox, and exactly what production email needs
- [`docs/SECURITY.md`](docs/SECURITY.md): threat model, controls, tests and known limitations
- [`docs/IMPLEMENTATION-REPORT-22-6-TO-22-10.md`](docs/IMPLEMENTATION-REPORT-22-6-TO-22-10.md): what was built in Days 22.6 to 22.10
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): GitHub and Vercel steps, environment variables

## Demo scope

Accounts, the admin console, persistent carts and wishlists, test checkout and order management are real and database-backed. **Payments are a test checkout only: no money is taken.** The first admin is created with `pnpm admin:bootstrap` (see `docs/ADMIN.md`); there is no public admin registration.

## Design references

Two MIT-licensed 21st.dev templates (Molten Ink, Slab Skate Shop by Kedhareswer Naidu) were
studied for composition and shopping-interaction patterns. No template code, images or assets
are included here. If any is adapted later, its MIT notice must be preserved.
