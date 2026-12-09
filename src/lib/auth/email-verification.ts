import { createHash, randomBytes, randomUUID } from "node:crypto";

import { getDb } from "@/lib/db";

import { safeNext } from "./safe-next";

/**
 * Email-verification tokens.
 *  - 256 random bits from the OS CSPRNG, sent only in the email link.
 *  - Only the SHA-256 hash is stored (table `verifications`), so a database leak cannot be turned into working links.
 *  - Valid for 24 hours, consumed atomically: the first successful use deletes the row, every later use fails.
 *  - Issuing a new token invalidates the user's earlier ones (a resend replaces the old link).
 * Nothing here logs a token or a link.
 */
export const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const PREFIX = "aporia:verify-email:";
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const looksLikeToken = (t: unknown): t is string => typeof t === "string" && /^[A-Za-z0-9_-]{43}$/.test(t);

export async function issueVerificationToken(userId: string): Promise<string> {
  const db = getDb();
  const token = randomBytes(32).toString("base64url"); // 43 URL-safe characters
  await db.$transaction([
    db.verification.deleteMany({ where: { identifier: { startsWith: PREFIX }, OR: [{ value: userId }, { expiresAt: { lt: new Date() } }] } }),
    db.verification.create({ data: { id: randomUUID(), identifier: PREFIX + hash(token), value: userId, expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS) } }),
  ]);
  return token;
}

/** Read-only check used to decide what the confirmation page shows. Never changes anything. */
export async function isVerificationTokenValid(token: unknown): Promise<boolean> {
  if (!looksLikeToken(token)) return false;
  const row = await getDb().verification.findFirst({ where: { identifier: PREFIX + hash(token), expiresAt: { gt: new Date() } }, select: { id: true } });
  return row !== null;
}

/**
 * Marks the token's user as verified and burns the token. Returns null for an unknown, expired or already used token,
 * else who was verified (the caller reports it; the email is only ever hashed into a handle).
 * The delete-by-id is the single-use guard: of two concurrent requests only one sees `count === 1`.
 */
export async function consumeVerificationToken(token: unknown): Promise<{ userId: string; email: string } | null> {
  if (!looksLikeToken(token)) return null;
  const db = getDb();
  return db.$transaction(async (tx) => {
    const row = await tx.verification.findFirst({ where: { identifier: PREFIX + hash(token), expiresAt: { gt: new Date() } } });
    if (!row) return null;
    const burned = await tx.verification.deleteMany({ where: { id: row.id } });
    if (burned.count !== 1) return null;
    const updated = await tx.user.updateMany({ where: { id: row.value }, data: { emailVerified: true } });
    await tx.verification.deleteMany({ where: { identifier: { startsWith: PREFIX }, value: row.value } });
    if (updated.count !== 1) return null;
    const user = await tx.user.findUnique({ where: { id: row.value }, select: { email: true } });
    return user ? { userId: row.value, email: user.email } : null;
  });
}

/**
 * The link in the email. The origin comes from the URL Better Auth built (so it follows BETTER_AUTH_URL, or the request
 * host when that is unset); the destination after confirming is carried as `next` and re-validated when used.
 */
export function confirmationLink(authUrl: string, token: string): string {
  const u = new URL(authUrl);
  const next = safeNext(u.searchParams.get("callbackURL") ?? undefined, "/account");
  const link = new URL("/confirm-email", u.origin);
  link.searchParams.set("token", token);
  if (next !== "/account") link.searchParams.set("next", next);
  return link.toString();
}
