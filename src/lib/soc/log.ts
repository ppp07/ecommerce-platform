import { scrubText } from "../security-events/redact";

/**
 * Structured, secret-free logging for the SOC integration. Only whitelisted fields are ever written, each a number,
 * boolean or short scrubbed code. Event payloads, response bodies, URLs, keys and headers have no way in.
 */
const FIELDS = new Set(["claimed", "sent", "retried", "dead", "held", "status", "code", "attempt", "host", "pending", "reason", "count", "kind"]);

export function socLog(level: "info" | "warn" | "error", msg: string, fields: Record<string, unknown> = {}) {
  const safe: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (!FIELDS.has(k)) continue;
    if (typeof v === "number" || typeof v === "boolean") safe[k] = v;
    else if (typeof v === "string") safe[k] = scrubText(v).value.slice(0, 80);
  }
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg: `soc.${msg}`, ...safe });
  (level === "info" ? console.log : level === "warn" ? console.warn : console.error)(line);
}
