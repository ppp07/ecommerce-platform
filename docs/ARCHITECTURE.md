# Architecture

## Principles
1. **Modular monolith.** One Next.js app; business logic lives in `src/modules/*`, not in route files.
2. **Server is the authority.** Price, stock, totals and roles are always recomputed on the server.
3. **Money is integer paise.** `src/lib/money.ts` formats INR with Indian digit grouping.
4. **Demo data is labelled.** Placeholder listings carry a visible "Demo listing" badge until real catalogue data exists.
5. **SOC-Lite stays independent.** Communication is outbound authenticated HTTP only. Never read SOC-Lite's database.

## Layout
```
src/
  app/                    Routes only (thin). Today: /, /collections/[slug], /cart, /gadget-match
    (planned) products/[slug], search, compare, wishlist, checkout, account, orders, admin
  components/
    ui/                   shadcn primitives (add one at a time, only when used)
    layout/               header, footer, mobile nav
    brand/ store/ motion/ APORIA-specific components
  modules/                Domain logic, one folder per feature (framework-light, unit-testable)
    catalog/ cart/ checkout/ accounts/ admin/ gadget-match/
  server/                 (planned) data access + services, `server-only`
  integrations/soc-lite/  (planned) single outbound client for normalised security events
  lib/                    Cross-cutting helpers: money, utils, navigation, collections
tests/e2e/                Playwright
docs/
```

## Decisions made
- **Next.js 16 without `cacheComponents`.** The scaffold enabled it by default; it conflicts with
  `dynamicParams = false` (needed for proper 404 status codes on unknown collections). Revisit
  when the catalogue needs Partial Prerendering.
- **ESLint 9.** ESLint 10 left unmet peer dependencies in the Next lint plugins.
- **TypeScript 5.9.x.** TypeScript 7 is outside `eslint-config-next`'s supported range (< 6.1).
- **shadcn `cn` replaced.** The CLI generated an import from an unrelated npm package named `cn`;
  replaced with the standard `clsx` + `tailwind-merge` helper in `src/lib/utils.ts`.
- **No Three.js / R3F.** No feature justifies the weight. GSAP is deferred.

## Decisions deferred (with current recommendation)
| Area | Recommendation | When |
|---|---|---|
| Database | Managed PostgreSQL (Neon via Vercel Marketplace), Mumbai region if offered | Catalogue milestone |
| ORM | Prisma 7.x (pin; npm `latest` currently points at an 8.0 RC) | Catalogue milestone |
| Auth | Better Auth, database sessions, server-side role checks | Accounts milestone |
| Validation | Zod on every server action / route handler | With first mutation |
| Payments | Razorpay, test mode only. Server creates the order; signed webhook confirms; idempotency key per order; card data never touches our server | Checkout milestone |
| Unit tests | Vitest for `modules/*` (Gadget Match scoring first) | With first module logic |
| Gadget Match | Deterministic filter then score then rank over real catalogue rows; AI optional later | After catalogue |
| SOC-Lite events | Normalised events (login failures, suspicious access, odd checkout, payment failures, admin actions) POSTed per the Day 20 contract, with timeout and retry, never blocking the user flow | After auth/payments |

## Security baseline
Validate env at startup, authorise on the server, rate-limit login and checkout, security headers,
least-privilege DB user, no secrets in the client bundle (`NEXT_PUBLIC_*` only for public values).
