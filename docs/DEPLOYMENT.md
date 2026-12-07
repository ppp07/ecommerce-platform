# Deployment (GitHub + Vercel) — preparation only

Nothing below has been done. No accounts are connected and no project, database or secret exists.

## Steps
1. Push `main` to GitHub (`ppp07/ecommerce-platform`). CI (`.github/workflows/ci.yml`) runs lint, typecheck and Playwright.
2. Create a Vercel account, import the repo. Framework preset: Next.js. Package manager is detected from `packageManager` (pnpm).
3. Set `NEXT_PUBLIC_SITE_URL` for Production. Preview deployments are created per pull request.
4. Keep `robots: noindex` (in `src/app/layout.tsx`) until the real catalogue launches.
5. Later: provision managed PostgreSQL, one database/branch per environment; add Razorpay **test** keys to Development and Preview only.

## Environment variable strategy
Development: `.env.local` (git-ignored). Preview/Production: Vercel project settings, separate
values per environment. `.env.example` documents names only. Validate at startup with Zod once
variables matter.

## Costs to verify at the time
Vercel Hobby is free but non-commercial; commercial use needs Pro. Managed Postgres has free
tiers. Razorpay test mode is free.

## Security
No real payments or production secrets during development; webhook signature verification and
rate limiting before any live traffic; security headers added with the checkout milestone.
