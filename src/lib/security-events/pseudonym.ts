import { createHmac } from "node:crypto";

/**
 * Keyed, non-reversible handles. SOC-Lite only needs an account handle to be STABLE (the rules group by it), and
 * its retention and access are part of our data-processing record, so no email address ever leaves APORIA.
 * Key: SOC_PSEUDONYM_SECRET, else the auth secret (always set in production), else a fixed development value.
 */
function key(): string {
  return process.env.SOC_PSEUDONYM_SECRET || process.env.BETTER_AUTH_SECRET || "aporia-dev-pseudonym-key";
}

const hmac = (purpose: string, value: string, length: number) => createHmac("sha256", key()).update(`${purpose}\0${value}`).digest("hex").slice(0, length);

/** Handle for an attempted login with no account behind it ("unknown-" + 16 hex). Case-insensitive on the email. */
export const unknownAccountHandle = (email: string) => `unknown-${hmac("account", email.trim().toLowerCase(), 16)}`;

/** Opaque, correlatable handle for a session. Derived from the session ROW id, never from the cookie value. */
export const sessionRef = (sessionId: string) => hmac("session", sessionId, 16);
