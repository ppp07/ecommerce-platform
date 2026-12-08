# Implementation report: Days 22.6 to 22.10

Running log. Each stage is appended as it completes.

## Decisions

- Better Auth with the Prisma adapter; database-backed rate limiting; Resend abstraction with a file outbox fallback.
- Static storefront pages stay static: the header is not session-dependent; Account links to `/account`, which redirects when signed out.
- Test accounts use `@aporia-test.example` with the worker pid in the address; cleanup is scoped so parallel workers never delete each other's users.
- All migrations and writes go to the Neon **dev** branch through the guard.

## Stage 22.6: Customer authentication: complete

- Schema + migration `20261208100000_auth` (users, sessions, accounts, verifications, rate_limits; case-insensitive unique email; role CHECK).
- Registration, login, logout, verification, password reset, protected account area, admin login shell, privacy page.
- 12 journey tests in `tests/journeys/auth.spec.ts` (success, failures, rate limits, mass assignment, open redirect, session revocation, unauthorized access); overhaul demo-only tests removed because the demo screens no longer exist.
- Fallbacks: dev email outbox when no Resend credentials.
- Open item for the user: Resend API key and verified sender domain for production.
