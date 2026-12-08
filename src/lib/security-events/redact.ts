/**
 * Secret and personal-data scrubbing for everything that leaves APORIA toward SOC-Lite.
 * SOC-Lite stores events as sent and does not redact, so this is the last line of defence; the first is the
 * per-event allow-list in catalog.ts. Values are replaced, never partially shown.
 */
export const REDACTED = "[redacted]";
const MAX_TEXT = 200;

const SECRET_PATTERNS: RegExp[] = [
  /[A-Za-z0-9_-]{40,}/, // opaque tokens: verification tokens (43 chars), signed cookies, API keys
  /eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/, // JWT-shaped
  /bearer\s+\S+/i,
  /aporia[._-]session/i, // our cookie name
  /(?:^|[\s=;])(?:session|token|secret|password|passwd|api[_-]?key|authorization)\s*[=:]\s*\S+/i,
  /\bre_[A-Za-z0-9]{16,}/, // Resend keys
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]+/i, // payment-provider keys
  /-----BEGIN [A-Z ]+-----/,
  /[^\s@]+@[^\s@]+\.[^\s@]+/, // email addresses
  /(?<!\d)(?:\d[ -]?){13,19}(?!\d)/, // card-number-shaped digit runs
];

// Control, format (zero-width, bidi) and line/paragraph separator characters.
const CONTROL = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

export type Scrub = { value: string; redacted: boolean };

/** Cleans control characters, bounds the length and replaces anything secret- or personal-data-shaped. */
export function scrubText(input: string, extraSecrets: readonly string[] = []): Scrub {
  const clean = input.replace(CONTROL, " ").trim().slice(0, MAX_TEXT);
  for (const s of extraSecrets) if (s && s.length >= 8 && clean.includes(s)) return { value: REDACTED, redacted: true };
  if (SECRET_PATTERNS.some((p) => p.test(clean))) return { value: REDACTED, redacted: true };
  return { value: clean, redacted: false };
}
