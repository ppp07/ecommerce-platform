/**
 * CSP violation reports (Day 41). PURE parsing and redaction, no I/O. A report is attacker-controlled input from anyone
 * who can reach the endpoint: nothing in it is trusted, rendered, executed or stored verbatim.
 *
 * Browsers send one of two shapes:
 *  - legacy `report-uri`: Content-Type `application/csp-report`, body `{"csp-report": {"blocked-uri": …}}`;
 *  - Reporting API `report-to`: Content-Type `application/reports+json`, body `[{"type":"csp-violation","body":{…}}]`.
 * Chromium uses `report-to` when a `Reporting-Endpoints` header is present; Firefox and Safari use `report-uri`. Both are
 * declared, so every browser reports through its own mechanism.
 *
 * What is kept: the violated directive (from a fixed list), the disposition, the origin of the blocked resource (scheme and
 * host only, or a keyword such as "inline"), the page PATH (no query, no fragment, identifier-like segments masked), the
 * source file's origin and path, and the line number. What is dropped: the policy (it contains the nonce), the `sample`
 * (it can contain page content), referrer, user agent, cookies, and every query string, fragment and credential.
 */
export const MAX_REPORT_BYTES = 8 * 1024;
export const MAX_REPORTS_PER_REQUEST = 10;
export const ACCEPTED_TYPES = ["application/csp-report", "application/reports+json", "application/json"] as const;

const DIRECTIVES = new Set([
  "default-src", "script-src", "script-src-elem", "script-src-attr", "style-src", "style-src-elem", "style-src-attr", "img-src", "font-src",
  "connect-src", "media-src", "object-src", "manifest-src", "worker-src", "frame-src", "child-src", "base-uri", "form-action", "frame-ancestors",
  "navigate-to", "trusted-types", "require-trusted-types-for", "upgrade-insecure-requests", "sandbox",
]);
const KEYWORDS = new Set(["inline", "eval", "wasm-eval", "self", "data", "blob", "mediastream", "filesystem", "trusted-types-policy", "trusted-types-sink", "about"]);

export type SafeReport = {
  directive: string;
  disposition: "enforce" | "report";
  blocked: string;
  page: string;
  source: string;
  line: number;
};

/** Origin only (`https://host`); keywords pass through; anything unparseable becomes "invalid". Never a path, query or credential. */
export function redactResource(raw: unknown): string {
  if (typeof raw !== "string" || raw === "") return "none";
  const v = raw.trim().toLowerCase();
  if (KEYWORDS.has(v)) return v;
  if (/^(data|blob|javascript|about|filesystem|mediastream):/.test(v)) return v.split(":")[0];
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:" && u.protocol !== "wss:" && u.protocol !== "ws:") return "other";
    return `${u.protocol}//${u.host}`.slice(0, 120);
  } catch {
    return "invalid";
  }
}

/** A page or source location: origin + path, with query and fragment removed and long identifier-like segments masked. */
export function redactLocation(raw: unknown): string {
  if (typeof raw !== "string" || raw === "") return "none";
  if (KEYWORDS.has(raw.trim().toLowerCase())) return raw.trim().toLowerCase();
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "other";
    const path = u.pathname.split("/").map((seg) => (/^[A-Za-z0-9_-]{20,}$/.test(seg) || /^\d{6,}$/.test(seg) ? ":id" : seg.slice(0, 60))).join("/");
    return `${u.protocol}//${u.host}${path}`.slice(0, 160);
  } catch {
    return "invalid";
  }
}

const pick = (o: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) if (o[k] !== undefined) return o[k];
  return undefined;
};

function sanitize(o: unknown): SafeReport | null {
  if (typeof o !== "object" || o === null || Array.isArray(o)) return null;
  const r = o as Record<string, unknown>;
  const rawDirective = pick(r, "effectiveDirective", "effective-directive", "violated-directive", "violatedDirective");
  if (typeof rawDirective !== "string") return null;
  const name = rawDirective.trim().toLowerCase().split(/\s+/)[0];
  const disposition = pick(r, "disposition") === "report" ? "report" : "enforce";
  const line = Number(pick(r, "lineNumber", "line-number"));
  return {
    directive: DIRECTIVES.has(name) ? name : "unknown",
    disposition,
    blocked: redactResource(pick(r, "blockedURL", "blocked-uri", "blockedUri")),
    page: redactLocation(pick(r, "documentURL", "document-uri", "documentUri")),
    source: redactLocation(pick(r, "sourceFile", "source-file")),
    line: Number.isInteger(line) && line >= 0 && line < 10_000_000 ? line : 0,
  };
}

export type ParseResult = { ok: true; reports: SafeReport[] } | { ok: false; status: 400 | 415; reason: "content_type" | "json" | "shape" };

export function parseReports(contentType: string | null, text: string): ParseResult {
  const type = (contentType ?? "").split(";")[0].trim().toLowerCase();
  if (!(ACCEPTED_TYPES as readonly string[]).includes(type)) return { ok: false, status: 415, reason: "content_type" };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, status: 400, reason: "json" };
  }
  const candidates: unknown[] = [];
  if (Array.isArray(data)) {
    for (const item of data.slice(0, MAX_REPORTS_PER_REQUEST)) {
      if (typeof item === "object" && item !== null && (item as { type?: unknown }).type === "csp-violation") candidates.push((item as { body?: unknown }).body);
    }
  } else if (typeof data === "object" && data !== null && "csp-report" in data) {
    candidates.push((data as Record<string, unknown>)["csp-report"]);
  } else if (typeof data === "object" && data !== null && (data as { type?: unknown }).type === "csp-violation") {
    candidates.push((data as { body?: unknown }).body);
  }
  const reports = candidates.map(sanitize).filter((x): x is SafeReport => x !== null);
  if (reports.length === 0) return { ok: false, status: 400, reason: "shape" };
  return { ok: true, reports };
}

/** Reads a request body up to `max` bytes; returns null as soon as it is exceeded (the rest is never buffered). */
export async function readCapped(req: Request, max: number): Promise<string | null> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Fixed-window limiter in memory. Per instance and best-effort by design (see docs/DAY-41-REPORT.md); bounded in size. */
export function createLimiter({ windowMs, max, maxKeys = 5_000 }: { windowMs: number; max: number; maxKeys?: number }) {
  const hits = new Map<string, { start: number; n: number }>();
  return {
    allow(key: string, now: number): boolean {
      const h = hits.get(key);
      if (!h || now - h.start >= windowMs) {
        if (!h && hits.size >= maxKeys) {
          for (const [k, v] of hits) if (now - v.start >= windowMs) hits.delete(k);
          if (hits.size >= maxKeys) return false; // table full of live windows: refuse rather than grow
        }
        hits.set(key, { start: now, n: 1 });
        return true;
      }
      h.n += 1;
      return h.n <= max;
    },
    size: () => hits.size,
    reset: () => hits.clear(),
  };
}

/** Decides which accepted reports are logged: one line per distinct report per window, a cap of distinct lines, and a count of what was held back. */
export function createLogGate({ windowMs, maxDistinct }: { windowMs: number; maxDistinct: number }) {
  let start = 0;
  let seen = new Set<string>();
  let suppressed = 0;
  return {
    /** Returns `{ log: true, suppressed }` (suppressed = held back in the previous window) or `{ log: false }`. */
    check(key: string, now: number): { log: false } | { log: true; suppressed: number } {
      let carried = 0;
      if (now - start >= windowMs) {
        carried = suppressed;
        start = now;
        seen = new Set();
        suppressed = 0;
      }
      if (seen.has(key) || seen.size >= maxDistinct) {
        suppressed += 1;
        return { log: false };
      }
      seen.add(key);
      return { log: true, suppressed: carried };
    },
    reset: () => {
      start = 0;
      seen = new Set();
      suppressed = 0;
    },
  };
}
