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

/**
 * Account handle ("acct-" + 16 hex), derived from the login email, case-insensitively. It is the SAME for failed and
 * successful logins and for known and unknown accounts, so SOC-Lite can correlate "failures then success" for one
 * account without ever receiving an email, and without APORIA looking anything up.
 */
export const accountHandle = (email: string) => `acct-${hmac("account", email.trim().toLowerCase(), 16)}`;

/** Opaque, correlatable handle for a session. Derived from the session ROW id, never from the cookie value. */
export const sessionRef = (sessionId: string) => hmac("session", sessionId, 16);
