/**
 * Content-Security-Policy with a per-request nonce (Day 40). PURE: no environment, no globals except Web Crypto, so it is
 * unit-tested directly and runs in the proxy.
 *
 * How Next.js uses it: `proxy.ts` generates a nonce for every request and sets the policy on the REQUEST headers; during
 * server rendering Next.js reads the nonce from that header and stamps it on its framework and page scripts. That only
 * works for dynamically rendered pages (a static page is built with no request, so it could never carry a nonce): every
 * page of this app is dynamic since Day 39.
 *
 * Production policy, and why each choice:
 *  - script-src 'self' 'nonce-…' 'strict-dynamic': only scripts carrying this request's nonce run, plus the scripts those
 *    load. No 'unsafe-inline', no 'unsafe-eval'. ('self' is ignored by browsers that honour strict-dynamic; it is the
 *    fallback for those that do not.)
 *  - style-src 'self' 'nonce-…': <style> and <link rel=stylesheet> must be same-origin or carry the nonce.
 *  - style-src-attr 'unsafe-inline': the ONE documented compatibility exception. The storefront sets `style="…"` attributes
 *    in server-rendered HTML (product tile colours, SVG art), and a nonce cannot apply to an attribute. Style attributes
 *    cannot run script; the residual risk is CSS-based content manipulation by an attacker who already injects markup. The
 *    exception is confined to attributes: inline <style> elements stay blocked. React/Motion changes made through the
 *    CSSOM (`element.style.x = …`) are not affected by CSP.
 *  - img-src 'self' data: blob:, font-src 'self', connect-src 'self': nothing is loaded from any third party. (`data:` is
 *    used by inline SVG images, `blob:` by image previews.)
 *  - object-src 'none', base-uri 'self', form-action 'self', frame-ancestors 'none', frame-src 'none',
 *    worker-src 'self', manifest-src 'self', media-src 'self'.
 *  - report-uri / report-to: violations go to our own endpoint (src/app/api/csp-report), which redacts and rate-limits them.
 *    No `'report-sample'`: report samples can contain page content.
 *  - upgrade-insecure-requests: only on a real HTTPS deployment, never on a loopback http server (it would break local
 *    production testing).
 * Development additionally needs 'unsafe-eval' (React's debugging), inline styles and websockets (hot reload); those are
 * added only when NODE_ENV is not production.
 */
/** Where violations are reported. `report-uri` is the legacy mechanism (Firefox, Safari); `report-to` names the group declared in the
 *  `Reporting-Endpoints` response header (Chromium). Same-origin and relative, so no new origin is ever allowed. */
export const REPORT_PATH = "/api/csp-report";
export const REPORT_GROUP = "csp-endpoint";
export const REPORTING_ENDPOINTS = `${REPORT_GROUP}="${REPORT_PATH}"`;

export type CspOptions = {
  nonce: string;
  /** `next dev`: relaxes exactly what development tooling needs. */
  dev?: boolean;
  /** A real HTTPS deployment: adds upgrade-insecure-requests. */
  upgradeInsecure?: boolean;
};

/** 16 random bytes (128 bits) from the platform CSPRNG, base64. A new value for every request, never cached or logged. */
export function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function buildCsp({ nonce, dev = false, upgradeInsecure = false }: CspOptions): string {
  if (!/^[A-Za-z0-9+/]{22}==$/.test(nonce)) throw new Error("CSP nonce must be 16 random bytes, base64 encoded.");
  const directives: string[] = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    dev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    ...(dev ? [] : ["style-src-attr 'unsafe-inline'"]),
    "img-src 'self' data: blob:",
    "font-src 'self'",
    dev ? "connect-src 'self' ws: wss:" : "connect-src 'self'",
    "media-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    `report-uri ${REPORT_PATH}`,
    `report-to ${REPORT_GROUP}`,
  ];
  if (upgradeInsecure && !dev) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}
