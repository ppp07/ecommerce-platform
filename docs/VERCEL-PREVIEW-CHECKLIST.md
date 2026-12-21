# Vercel preview checklist (Day 41; investigation only, nothing created or deployed)

Variable **names only**. Set values in Vercel project settings per environment; never commit them.

## Before creating the project (needs explicit authorisation)
- [ ] Decide the plan (Hobby is non-commercial), the domain, and the Neon branch for previews (see `DATABASE-RELIABILITY.md`).
- [ ] Import the repo; framework Next.js; package manager pnpm (from `packageManager`). No build override needed.
- [ ] Build needs **no database and no secrets**; do not expose DB or auth secrets to the build step.

## Variables by environment
| Name | Preview | Production | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | optional | **required at build and runtime** | Inlined at build; https canonical origin |
| `DATABASE_URL` | required | required | **Pooled** Neon URL; add `sslmode=verify-full` explicitly (silences the pg SSL-mode warning) |
| `DATABASE_URL_UNPOOLED` | not for the app | release pipeline only | Direct URL for migrations; keep out of runtime |
| `DATABASE_POOL_MAX` | `3` to `5` | `3` to `5` | Serverless: many instances, small pools (default 10 is too high) |
| `BETTER_AUTH_SECRET` | required, unique per environment | required | 32+ random chars |
| `BETTER_AUTH_URL` | unset (uses `VERCEL_URL`) | **required** | Never inferred from `VERCEL_URL` in production |
| `AUTH_TRUSTED_ORIGINS` | optional | optional | Explicit https origins, no wildcards. Previews also trust `VERCEL_BRANCH_URL` automatically |
| `RESEND_API_KEY`, `EMAIL_FROM` | both or neither | both or neither | Preview should stay on the outbox or a test sender |
| `CRON_SECRET` | if the outbox drain is used | required if used | 16+ chars |
| SOC-Lite settings | see `.env.example` | see `.env.example` | Only when the integration is enabled |

System variables Vercel provides (do not set): `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_BRANCH_URL`.

## Behaviour to expect on a preview
- Auth base URL = `https://$VERCEL_URL`; the branch alias `https://$VERCEL_BRANCH_URL` is an additional trusted origin. Other aliases or
  a custom preview domain must be listed in `AUTH_TRUSTED_ORIGINS`. Cookies are `Secure`.
- Vercel Deployment Protection sits in front of previews (SSO); confirm sign-up/sign-in links in emails still resolve for testers.
- **CSP:** the policy blocks Vercel Toolbar / Live feedback scripts (they carry no nonce). Expected; do not loosen the policy. Disable the
  toolbar on previews or accept the console violations; they will appear in `csp.violation` logs.
- `x-forwarded-for` is set by Vercel, so per-IP rate limits and CSP-report limits work there (known limitation 3 in `SECURITY.md`).
- Rate limits and the CSP-report limiter are per instance in memory except auth limits (database); see `SECURITY.md`.
- HSTS: decide on `includeSubDomains` before the real domain (a preview host is a different registrable domain, so unaffected).
- Prisma: `@prisma/adapter-pg` with `pg`, no native query engine, so no bundling workaround is expected; confirm on the first preview build.

## Smoke checks on the first preview (Day 42)
`/api/health/live` 200; `/api/health/ready` 200; `pnpm env:check --production --no-file` with the preview variables exported in a
shell (not committed); sign-up, sign-in, cart, checkout (test mode); response headers include CSP with nonce and
`Reporting-Endpoints`; real-browser CSP report delivery; cold-start timings; `/_global-error` behaviour.
