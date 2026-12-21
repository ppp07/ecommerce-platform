# Authentication

Self-hosted **Better Auth 1.7** on Prisma + Neon. No third-party identity provider.

## Layers

1. `src/proxy.ts`: optimistic gate. No session cookie on `/account`, `/checkout`, `/verify-email`, `/admin/*` redirects to a login page. Cookie presence only; never trusted for authorization.
2. `src/lib/auth/session.ts`: the real checks, run server-side in every page, Server Action and route handler (`requireUser`, `requireVerifiedUser`, `requirePermissionPage`, `assertUser`, `assertVerifiedUser`, `assertPermission`).
3. `src/lib/permissions.ts`: role → permission matrix (CUSTOMER none; STAFF catalogue/inventory/orders; ADMIN everything).

## Security properties

- Passwords hashed by Better Auth (scrypt); policy: 10–128 chars, no common passwords, no repeated-character runs, must not contain the email local part.
- Session cookie `aporia.session_token`: HttpOnly, SameSite=Lax, `Secure` and `__Secure-`-prefixed in production (always, except on a loopback address such as `http://localhost:3100`), host-only (no `Domain` attribute, so sibling subdomains never receive it), and Secure in development only when the base URL is https; 7-day expiry, refreshed daily; revoked server-side on sign-out and on password reset.
- Rate limits stored in the database (`rate_limits`): sign-in and sign-up 5/min, reset and verification emails 3/5 min.
- Sign-in errors and password-reset responses are identical for known and unknown emails.
- **Disabled accounts (Day 38).** `users.status` is `ACTIVE` or `DISABLED`; `status` is `input: false` like `role`. A disabled account cannot obtain a session by any route (a Better Auth `session.create.before` hook refuses it, after the password verified, so nothing is revealed to someone without valid credentials), loses every session the moment it is disabled, and is treated as signed out by `getCurrentUser()` on every page, Server Action and Route Handler (any status other than `ACTIVE` fails closed). Only an ADMIN holding `user:disable` can change it, never one's own account, and never the last active administrator. See `ADMIN.md`.
- `role` is `input: false`: clients can never set it. Roles change only through the bootstrap/promote scripts or an admin action.
- `?next=` is restricted to same-origin relative paths.
- Privacy notice acceptance is required at registration and timestamped; marketing consent is optional, off by default, and timestamped when given.
- Email verification is required before checkout (`requireVerifiedUser`). Tokens are random, stored hashed, single-use and valid for 24 h; the link opens a confirmation page and never signs anyone in. See `EMAIL.md`.

## Email

`src/lib/email`: Resend REST when `RESEND_API_KEY` + `EMAIL_FROM` are set. Otherwise development writes JSON files to `.data/outbox/` (git-ignored). In production with neither configured, nothing is sent and the failure is logged; **production needs a Resend key and a verified sender domain** (external action).

## Environment

See `.env.example`. `BETTER_AUTH_SECRET` is mandatory (32+ chars) in production.

## Known limitations

- `/api/auth/get-session` returns the session token to its owner (Better Auth default); the cookie is HttpOnly so page scripts cannot read it.
- No social login, MFA or passkeys yet.

## Base URL, trusted origins and cookies (Day 39)

All of it comes from `src/lib/env` (validated; nothing is guessed):
- `BETTER_AUTH_URL` is required in production, must be an https origin (no path, query or credentials), and is the base for cookies, Origin checks and email links. Plain `http` is accepted only for a loopback address with no Vercel environment (CI, `pnpm start`, Playwright).
- `VERCEL_URL` (the per-deployment host, not the custom domain) is used only on a Vercel **Preview**, and only when `BETTER_AUTH_URL` is unset. On Production it is never a fallback.
- `AUTH_TRUSTED_ORIGINS`: each entry an https origin; no wildcards in production. Preview aliases must be listed explicitly if they differ from `VERCEL_URL`.
- Missing or malformed values make the auth instance refuse to start (the error names the variable, never its value); they can no longer yield a non-`Secure` cookie or a wrong-host email link.
- `__Secure-` cookies can only be set over https, so a production site served over plain http cannot sign anyone in; that is intended. `proxy.ts` reads both cookie names.
