# Email and verification

Customers must verify their email address before they can check out. This page explains how verification works, how to test it locally, and exactly what production needs.

## How verification works

1. **Register** (`/register`). The account is created and the customer is signed in, but unverified.
2. **A token is created** (`src/lib/auth/email-verification.ts`): 256 random bits from the OS CSPRNG. Only its **SHA-256 hash** is stored (table `verifications`, identifier `aporia:verify-email:<hash>`, value = user id), valid for **24 hours**.
3. **An email is built** with a link `<origin>/confirm-email?token=<token>`. The origin comes from `BETTER_AUTH_URL`, or from the request host when that is unset.
4. **The customer opens the link.** The page only *shows* a "Confirm email address" button. Nothing changes on open, so mail scanners and link previews cannot use the token up, and the link never signs anybody in.
5. **The button confirms.** A Server Action deletes the token row and sets `emailVerified = true` in one transaction. The delete is the single-use guard: of any number of simultaneous requests, exactly one succeeds. Invalid, expired, reused and tampered tokens all give the same message.
6. **Sending again replaces the link**: issuing a token deletes the customer's earlier ones. Resending is rate limited (3 per 5 minutes per client).

Better Auth's own `GET /api/auth/verify-email` (a stateless signed token that is neither stored nor single-use, and signs the holder in) is **closed** (404). This flow is the only way to verify an address.

Unverified customers can sign in, browse and fill a cart. `/checkout` redirects them to `/verify-email`, and a forged order request is refused server-side (`UNVERIFIED`).

## Testing locally (no email account needed)

Nothing is delivered to a real mailbox from your computer unless Resend is configured. Instead each email is saved to `.data/outbox/` and shown in a **development inbox**.

1. `pnpm dev`, open `/register`, create an account (any address works, even a real one: nothing is sent to it).
2. The next page shows a dashed "**Development mode**" box with **Open the development inbox**. (Or go to `http://localhost:<port>/dev/outbox`.)
3. Click **Open the link in this email**, then **Confirm email address**. `/account` now says *Verified*.
4. **Send verification email again** produces a new message there and kills the old link.

Notes:
- The inbox is at `/dev/outbox` and returns **404 in any production build**, even with `EMAIL_OUTBOX=1`. `readOutbox()` returns nothing in production.
- Links use `BETTER_AUTH_URL` when it is set. **If you set it in `.env.local`, its port must match the port `next dev` runs on**; otherwise leave it unset in development and the request host is used.
- To start fresh, delete `.data/outbox/` (it is git-ignored).

## Production: what you must configure

Real delivery has **not been tested** (it needs your Resend account and domain, which this project does not have). Everything below is what the code expects; the request format is unit-tested against a simulated Resend endpoint, and rejections are handled, but no real message has been sent.

| Variable | Required | Notes |
|---|---|---|
| `RESEND_API_KEY` | yes | Create at resend.com → API Keys ("Sending access" is enough). Server-side secret: set in Vercel, never commit. |
| `EMAIL_FROM` | yes | e.g. `APORIA <orders@mail.yourdomain.com>`. The domain must be verified in Resend. **Both** variables must be set; with only one, nothing is sent. |
| `BETTER_AUTH_URL` | yes | The public https origin (e.g. `https://shop.yourdomain.com`). Email links are built from it. |
| `BETTER_AUTH_SECRET` | yes | 32+ random characters (`openssl rand -base64 32`). |
| `EMAIL_OUTBOX` | **no** | Test-only. Do not set in production (it makes the server write message files, tokens included, to disk). |

Domain verification (in the Resend dashboard → Domains → Add domain): Resend shows the exact records to add at your DNS provider, typically an **SPF** TXT record, a **DKIM** record, and a return-path (MX/TXT) record for the sending subdomain. Add them, wait for "Verified", then use an address on that domain in `EMAIL_FROM`. Adding a **DMARC** TXT record (`_dmarc`) is strongly recommended for deliverability. Use a subdomain (e.g. `mail.`) so your main domain's reputation is separate. Check Resend's current documentation for the precise record values.

Quick check without your own domain: Resend documents a shared test sender, `onboarding@resend.dev`, which can only deliver to the email address of your own Resend account. Setting `EMAIL_FROM="APORIA <onboarding@resend.dev>"` with a key lets you confirm an inbox receives the message. Confirm current behaviour in Resend's docs; this has not been verified here.

Behaviour when email is not configured in production: sign-up still works, nothing is sent, one log line says so (never the message), and the verify page tells the customer that email delivery is not set up. After configuring, customers press **Send verification email again**.

## Security properties (all tested in `tests/journeys/email-verification.spec.ts` and `tests/db/email.spec.ts`)

- Token: CSPRNG, 43 URL-safe characters, never stored in clear, never logged (the dev log line names only subject, recipient and file).
- Single use and atomic: 8 simultaneous confirmations verify exactly once.
- Expiry enforced at confirmation time, even if the page was already open.
- A link verifies only the account it was issued for, whoever is signed in.
- Malformed, tampered, wrong-length and injection-style tokens are rejected without touching the database.
- No public endpoint, page or file lists tokens in production.

Known limitation: the confirm action is not separately rate limited. With 256-bit tokens guessing is infeasible, so this is accepted.
