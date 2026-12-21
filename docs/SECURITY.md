# Security

What is protected, how, where it is tested, and what is deliberately **not** covered. Payments are a test checkout only: no card data, no real processing, nothing to leak.

## Layers

| Layer | Where | Role |
|---|---|---|
| 1. Optimistic gate | `src/proxy.ts` | Sends visitors with no session cookie away from `/account`, `/admin`, `/checkout`. Redirects and protected responses are `private, no-store`. **Not authorization.** |
| 2. Server authorization | `src/lib/auth/session.ts`, `src/lib/permissions.ts` | Every protected page, Server Action and Route Handler re-validates the session against the database and checks a named permission. Customers get a 404 on `/admin/*`. |
| 3. Validation | zod schemas in `src/modules/*/schemas.ts` | All input is parsed server-side; the client's checks are conveniences only. |
| 4. Database | CHECK constraints, unique indexes, transactions | The last line: negative stock, mismatched totals, a second default address or a non-TEST payment mode are rejected by Postgres itself. |

## Controls

- **Authentication**: Better Auth, self-hosted. Passwords are hashed (scrypt, Better Auth default) and checked against `password-policy.ts`. Email verification is required before checkout.
- **Email verification**: random 256-bit tokens, stored as SHA-256 hashes, 24 h expiry, atomically single-use, replaced on resend; the link opens a confirmation page and never signs anyone in, so link scanners cannot consume it; Better Auth's stateless verify endpoint is closed. See `EMAIL.md`.
- **Roles**: `CUSTOMER`, `STAFF` (`product:read`, `inventory:adjust`, `order:read`, `order:update`), `ADMIN` (all). `role` is `input: false`, so it cannot be set through sign-up or profile update (mass assignment). There is **no public admin registration**; the first admin is created with `pnpm admin:bootstrap` (see `ADMIN.md`), which refuses a second bootstrap and never demotes the last admin.
- **Account disable (Day 38)**: `users.status`; admin-only (`user:disable`); sessions deleted atomically with the change; sign-in refused after password verification; every request refused for a non-`ACTIVE` account; never the last active administrator and never oneself; audited. See `ADMIN.md`.
- **Sessions**: cookie-based, `HttpOnly`, `SameSite=Lax`, `Secure` over https, 7-day expiry refreshed daily, server-side revocation on sign-out and on password reset.
- **CSRF**: Better Auth rejects mutating requests whose `Origin` is not trusted (including sign-out of a live session). Next.js compares `Origin` with `Host` for Server Actions. Both are tested with a forged foreign origin.
- **Open redirect**: `safe-next.ts` only accepts same-site relative paths for `?next=`.
- **Rate limiting**: database-backed (`rate_limits`), so it holds across serverless instances. Sign-in and sign-up 5/min, password reset and verification emails 3/5 min, per client IP.
- **Commerce integrity**: prices are always recomputed on the server; the client's totals are only compared to detect a stale cart (`PRICE_CHANGED`). Stock is decremented with an atomic conditional `UPDATE`; orders are idempotent per `(userId, idempotencyKey)`; status changes are compare-and-set. Details in `ORDERS.md`.
- **Auditability**: admin writes record an `audit_logs` row in the same transaction; stock changes write `inventory_movements`.
- **Injection**: Prisma parameterises every query; the few raw queries use tagged templates. There is one `dangerouslySetInnerHTML`, in `product-art.tsx`, and it renders SVG generated from fixed internal values, never user input. React escapes everything else.
- **Secrets**: `.env.local`, `.neon` and `.mcp.json` are git-ignored; nothing in the repo or in CI holds a credential. CI scans the full Git history with gitleaks (`.gitleaks.toml` silences only four reviewed test fixtures); the repository is public, so a committed secret is a published secret. Public endpoints were checked not to echo connection strings or secrets.

## HTTP headers (`next.config.ts`)

Every response: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, a restrictive `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`; `X-Powered-By` removed.

**Content-Security-Policy (Day 40): nonce-based, built per request in `src/proxy.ts` from `src/lib/security/csp.ts`.** `script-src 'self' 'nonce-…' 'strict-dynamic'` (no `unsafe-inline`, no `unsafe-eval`); `style-src 'self' 'nonce-…'`; `style-src-attr 'unsafe-inline'` as the one documented exception (server-rendered `style="…"` attributes cannot carry a nonce; style attributes cannot run script); `img-src 'self' data: blob:`, `font-src 'self'`, `connect-src 'self'`, `media-src`, `manifest-src`, `worker-src 'self'`, `frame-src 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`; `upgrade-insecure-requests` only on a real HTTPS deployment. A fresh 128-bit nonce per request, never logged, never cached (pages are `no-store`). Development adds `unsafe-eval`, inline styles and websockets for tooling only. Motion's injected `<style>` receives the nonce through `<MotionConfig nonce>`. See `DAY-40-REPORT.md`. Other static headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`) stay in `next.config.ts`; HSTS is unchanged and still `includeSubDomains` (F11 undecided).

## Tests

**Account disable (Day 38):** `tests/journeys/account-disable.spec.ts` (customer, staff and administrator through the real console, replayed Server Actions by customer, staff and anonymous callers, enforcement when a session row survives) and `tests/db/account-status.spec.ts` (last-administrator rule, two administrators disabling each other concurrently, input limits, database constraints). Both enforcement points were mutation-checked: removing either makes tests fail.

`tests/journeys/security.spec.ts` (8 tests), plus the authorization and integrity tests in the other journey specs:

- headers present on pages, redirects and API responses; the CSP raises **no violation** on storefront, account, checkout and admin pages (measured in a real browser);
- markup in product and customer names renders as text and never executes; SQL-injection-style strings in search, filters, admin queries and sign-in are inert and the catalogue is unchanged;
- 600 KB and 6 MB inputs, malformed JSON and wrong types are rejected without a 5xx and without storing anything; a 900 KB description replayed through a Server Action is refused;
- sign-up and password-reset rate limits trip;
- cross-origin auth requests and a replayed Server Action from a foreign origin change nothing (with a same-origin positive control);
- anonymous callers get no sessions and no secrets; `/.env`, `/.git/config`, `/prisma/schema.prisma` are not served.

Elsewhere: forged Server Action replays by customer, anonymous and staff (with admin/staff positive controls), oversell, double submit, cancel-vs-ship races, mass assignment, open redirect, session revocation. `pnpm audit --prod` reported no known vulnerabilities on 2026-12-08.

## Known limitations (deliberate, documented)

1. **CSP residual exceptions (Day 40, updated Day 41).** Scripts are nonce-only. `style-src-attr 'unsafe-inline'` remains for inline style attributes (CSS-only; no script execution). Next.js 16.5 pre-renders its own built-in `_global-error.html` at build time with no nonce, so its framework scripts cannot run under the policy and it never hydrates; `src/app/global-error.tsx` is the runtime boundary and works without JavaScript (plain links). The policy was not weakened for it. Violations are reported to `/api/csp-report` (see `OPERATIONS.md`); real browser delivery is unverified until the preview.
2. **Sign-up reveals whether an email is registered.** This is a usability trade-off. It is bounded by the sign-up rate limit; sign-in and password-reset responses do not reveal it.
3. **Rate limiting trusts `x-forwarded-for`.** Correct on Vercel, where the platform sets it. Behind any other proxy, make sure the proxy overwrites the header, or clients can pick their own bucket.
4. **No multi-factor authentication, no per-account lockout** (only per-IP limits). No CAPTCHA. Accounts can now be disabled by an administrator (Day 38), a manual response, not an automatic one.
4a. **Disabled-account window.** An account is disabled and its sessions deleted atomically. A sign-in that read the old status a moment before the commit could still insert one session afterwards. APORIA's own pages and actions refuse and remove it on the next request, but Better Auth's own endpoints (`/api/auth/*`) would still answer for that one session until then. The window is milliseconds wide and only exists for a sign-in racing the disable.
4c. **Environment validation (Day 39).** `src/lib/env` validates configuration at server start and on first use: required production variables, https, no wildcard trusted origins, no placeholder secrets, no `NEXT_PUBLIC_` secrets; errors name variables, never values. It is deliberately not run by `next build`. `register()` logs the problem (names only) and does NOT throw, because a throwing instrumentation hook makes Next answer every request, including the health routes, with a bare 500 (Day 41). The guarantee is per request: auth, the database client and the catalogue loader each refuse to work under an invalid production configuration (tested), rather than the process exiting. Build-time inlined `NEXT_PUBLIC_SITE_URL` cannot be verified at runtime.
4b. **`pnpm audit` is not enough.** It reported no vulnerabilities for Next.js 16.5.1 while GitHub's advisory database listed five high-severity and three moderate ones (fixed in 16.5.2). CI keeps the audit as a backstop; Dependabot alerts and security updates must be enabled in the repository settings (both were disabled on 2026-12-19) and framework releases are read against the vendor's notes.
5. **No image upload**; products reference image paths under `/public`. This avoids an entire class of upload attacks until a storage design (with content scanning) exists.
6. **Test checkout only.** `paymentMode='TEST'` is enforced by a CHECK constraint. Real payments need a gateway integration, signed webhooks, and a PCI scope review first.
7. **Email**: without `RESEND_API_KEY`, `EMAIL_FROM` and a verified sender domain, mail goes to `.data/outbox/` (development only; viewable at `/dev/outbox`, a 404 in production). Real delivery is untested until you configure Resend. See `EMAIL.md`.
8. **The seed overwrites catalogue edits** made in the admin for seeded products (inventory rows are create-only). Do not run it against a database with real catalogue changes.

## Reporting

Report suspected vulnerabilities privately to the repository owner; do not open a public issue with exploit details.
