# Deployment (GitHub + Vercel) — preparation only

Preparation only: nothing below has been done by the repository itself.

## Steps
1. Push `main` to GitHub (`ppp07/ecommerce-platform`). CI (`.github/workflows/ci.yml`) runs lint, typecheck and all three Playwright suites against a throwaway Postgres container.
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
No real payments or production secrets during development; security headers and rate limiting are in place (see `SECURITY.md`); webhook signature verification and a payment-gateway review are required before any live payment.

## Before going live

- Required configuration is listed in `DAY-39-REPORT.md` section 5 and validated at server start by `src/lib/env` (`pnpm env:check --production --no-file` checks a shell environment; it prints names, never values). A production server refuses to serve without: `DATABASE_URL`, `BETTER_AUTH_SECRET` (32+ random chars, not a placeholder), `BETTER_AUTH_URL` (https, origin only) and `NEXT_PUBLIC_SITE_URL` (https; also at build time).
- The **build needs no database and no secrets** (Day 39). Do not give the build step production credentials it does not need.
- On a Vercel Preview, `VERCEL_URL` is used as the base URL only when `BETTER_AUTH_URL` is unset; on Production it is never used. Set `BETTER_AUTH_URL` to the canonical domain for Production.
- `RESEND_API_KEY` and an `EMAIL_FROM` on a verified sender domain; without them email only goes to the dev outbox.
- Create the first admin with `pnpm admin:bootstrap` against the right branch.
- Apply migrations with `prisma migrate deploy` as a release step.

- Health probes: `/api/health/live` and `/api/health/ready` (contract in `OPERATIONS.md`). Vercel preview variables and checks: `VERCEL-PREVIEW-CHECKLIST.md`. Neon branches, pooling, restore and retention: `DATABASE-RELIABILITY.md`.
