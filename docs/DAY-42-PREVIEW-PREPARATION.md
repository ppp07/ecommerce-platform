# Day 42: preview preparation (local only; stopped before provider actions)

Date: 2026-12-21. Branch `feat/day-42-preview-preparation` from `main` (`0e31e01`, Day 41 merged via PR #17). Uncommitted. No Vercel, Neon,
DNS, billing or credential action was taken.

## Verified locally
- `pnpm env:check --production --no-file` in an isolated shell (`env -i`) with **dummy** preview values (`VERCEL_ENV=preview`, `VERCEL_URL`,
  `VERCEL_BRANCH_URL`, pooled-style `DATABASE_URL` with `sslmode=verify-full`, a 32+ char dummy `BETTER_AUTH_SECRET`, `DATABASE_POOL_MAX=3`):
  **ok**, one warning (no Resend, expected). Without the database URL and secret it correctly reports both as errors.
  So a preview needs only: `DATABASE_URL`, `BETTER_AUTH_SECRET`, optionally `DATABASE_POOL_MAX`; no `NEXT_PUBLIC_SITE_URL` or `BETTER_AUTH_URL`.
- No `vercel.json` is needed (Next.js preset, pnpm from `packageManager`). The Vercel CLI is not installed; the Neon CLI is, and was not used.

## Runbook for the person holding the credentials (each step needs you)
1. **Neon (console or `neon` CLI, needs your login):** create a `preview` branch from `dev` (never from production), copy its **pooled** URL.
   Cost: branches count toward plan limits; check the plan. Run `pnpm db:migrate` against it only with `NEON_BRANCH=preview` and
   `DB_ALLOWED_BRANCHES=dev,preview` for that single run (the guard refuses otherwise); seed only disposable data.
2. **Vercel (needs your account; Hobby is non-commercial):** import `ppp07/ecommerce-platform`; Preview environment variables:
   `DATABASE_URL`, `BETTER_AUTH_SECRET` (new random value, not the dev one), `DATABASE_POOL_MAX=3`. Leave `RESEND_*` unset. Keep Deployment Protection on.
3. Open a PR to get a preview, then run the smoke list in `VERCEL-PREVIEW-CHECKLIST.md`.

## Stop point
I stopped here because steps 1 to 2 need your credentials, may create paid or plan-limited resources, and choose the plan and domain.
Tell me when the preview URL exists (or paste nothing secret, only the URL) and I will run the smoke checks and measure cold starts.
