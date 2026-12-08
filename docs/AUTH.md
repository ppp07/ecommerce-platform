# Authentication

Self-hosted **Better Auth 1.7** on Prisma + Neon. No third-party identity provider.

## Layers

1. `src/proxy.ts`: optimistic gate. No session cookie on `/account`, `/checkout`, `/verify-email`, `/admin/*` redirects to a login page. Cookie presence only; never trusted for authorization.
2. `src/lib/auth/session.ts`: the real checks, run server-side in every page, Server Action and route handler (`requireUser`, `requireVerifiedUser`, `requirePermissionPage`, `assertUser`, `assertVerifiedUser`, `assertPermission`).
3. `src/lib/permissions.ts`: role → permission matrix (CUSTOMER none; STAFF catalogue/inventory/orders; ADMIN everything).

## Security properties

- Passwords hashed by Better Auth (scrypt); policy: 10–128 chars, no common passwords, no repeated-character runs, must not contain the email local part.
- Session cookie `aporia.session_token`: HttpOnly, SameSite=Lax, Secure when the base URL is https; 7-day expiry, refreshed daily; revoked server-side on sign-out and on password reset.
- Rate limits stored in the database (`rate_limits`): sign-in and sign-up 5/min, reset and verification emails 3/5 min.
- Sign-in errors and password-reset responses are identical for known and unknown emails.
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
