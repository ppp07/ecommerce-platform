import { expect, test } from "@playwright/test";
import { NextRequest } from "next/server";

import { buildCsp, generateNonce } from "../../src/lib/security/csp";
import { proxy } from "../../src/proxy";

const directive = (csp: string, name: string) => csp.split("; ").find((d) => d === name || d.startsWith(`${name} `));
const NONCE = generateNonce();
const prod = () => buildCsp({ nonce: NONCE });

test.describe("nonce generation", () => {
  test("16 random bytes, base64, 24 characters", () => {
    expect(generateNonce()).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(Buffer.from(generateNonce(), "base64")).toHaveLength(16);
  });
  test("never repeats (20,000 draws)", () => {
    const seen = new Set(Array.from({ length: 20_000 }, generateNonce));
    expect(seen.size).toBe(20_000);
  });
  test("bytes look random: every bit position is set about half the time", () => {
    const n = 4000;
    const ones = new Array(128).fill(0);
    for (let i = 0; i < n; i++) {
      const b = Buffer.from(generateNonce(), "base64");
      for (let bit = 0; bit < 128; bit++) if (b[bit >> 3] & (1 << (bit & 7))) ones[bit]++;
    }
    for (const c of ones) {
      expect(c / n).toBeGreaterThan(0.44);
      expect(c / n).toBeLessThan(0.56);
    }
  });
  test("buildCsp refuses anything that is not a 16-byte base64 nonce", () => {
    for (const bad of ["", "abc", "a'; script-src *; '", `${NONCE}x`, "AAAAAAAAAAAAAAAAAAAAAA"]) expect(() => buildCsp({ nonce: bad }), bad).toThrow();
  });
});

test.describe("production policy", () => {
  test("scripts: nonce and strict-dynamic only, no unsafe-inline, no unsafe-eval", () => {
    expect(directive(prod(), "script-src")).toBe(`script-src 'self' 'nonce-${NONCE}' 'strict-dynamic'`);
  });
  test("styles: nonce for elements; inline only for style ATTRIBUTES (the one documented exception)", () => {
    expect(directive(prod(), "style-src")).toBe(`style-src 'self' 'nonce-${NONCE}'`);
    expect(directive(prod(), "style-src-attr")).toBe("style-src-attr 'unsafe-inline'");
  });
  test("every restriction is present", () => {
    const csp = prod();
    for (const d of ["default-src 'self'", "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self'", "media-src 'self'", "manifest-src 'self'", "worker-src 'self'", "frame-src 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"]) {
      expect(directive(csp, d.split(" ")[0]), d).toBe(d);
    }
  });
  test("no wildcard, no http:, no remote host, no unsafe-eval anywhere", () => {
    const csp = prod();
    expect(csp).not.toMatch(/\*|http:|https:|unsafe-eval|wasm-unsafe-eval/);
    expect(csp.match(/'unsafe-inline'/g)).toHaveLength(1); // style-src-attr only
  });
  test("upgrade-insecure-requests only when asked", () => {
    expect(prod()).not.toContain("upgrade-insecure-requests");
    expect(buildCsp({ nonce: NONCE, upgradeInsecure: true })).toContain("upgrade-insecure-requests");
  });
  test("the nonce appears exactly twice and only inside nonce sources", () => {
    expect(prod().split(NONCE)).toHaveLength(3);
  });
});

test.describe("development policy", () => {
  const dev = buildCsp({ nonce: NONCE, dev: true, upgradeInsecure: true });
  test("adds only what tooling needs", () => {
    expect(directive(dev, "script-src")).toContain("'unsafe-eval'");
    expect(directive(dev, "style-src")).toBe("style-src 'self' 'unsafe-inline'");
    expect(directive(dev, "connect-src")).toBe("connect-src 'self' ws: wss:");
  });
  test("never upgrades and keeps the structural restrictions", () => {
    expect(dev).not.toContain("upgrade-insecure-requests");
    for (const d of ["object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'"]) expect(dev).toContain(d);
  });
});

test.describe("proxy: propagation and gate", () => {
  const saved = { ...process.env };
  const setEnv = (e: Record<string, string>) => Object.assign(process.env, e);
  test.afterEach(() => {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  });
  const req = (path: string, headers: Record<string, string> = {}) => new NextRequest(`http://localhost:3000${path}`, { headers });
  const nonceOf = (csp: string | null) => csp?.match(/'nonce-([^']+)'/)?.[1];

  test("the response header and the forwarded REQUEST header carry the same fresh nonce (Next stamps scripts from the request header)", () => {
    setEnv({ NODE_ENV: "production" });
    const res = proxy(req("/shop"));
    const responseNonce = nonceOf(res.headers.get("content-security-policy"));
    expect(responseNonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(nonceOf(res.headers.get("x-middleware-request-content-security-policy"))).toBe(responseNonce);
  });
  test("two requests never share a nonce", () => {
    setEnv({ NODE_ENV: "production" });
    const nonces = new Set(Array.from({ length: 200 }, () => nonceOf(proxy(req("/")).headers.get("content-security-policy"))));
    expect(nonces.size).toBe(200);
  });
  test("a client-supplied CSP or path header is overwritten, never trusted", () => {
    setEnv({ NODE_ENV: "production" });
    const res = proxy(req("/shop", { "content-security-policy": "script-src 'unsafe-inline'", "x-aporia-path": "/admin/forged" }));
    const forwarded = res.headers.get("x-middleware-request-content-security-policy")!;
    expect(directive(forwarded, "script-src")).toMatch(/^script-src 'self' 'nonce-[^']+' 'strict-dynamic'$/);
    expect(res.headers.get("x-middleware-request-x-aporia-path")).toBe("/shop");
  });
  test("upgrade-insecure-requests on a real HTTPS deployment only", () => {
    setEnv({ NODE_ENV: "production", VERCEL_ENV: "production", BETTER_AUTH_URL: "https://shop.example.test" });
    expect(proxy(req("/")).headers.get("content-security-policy")).toContain("upgrade-insecure-requests");
    setEnv({ NODE_ENV: "production", BETTER_AUTH_URL: "http://localhost:3100" });
    delete process.env.VERCEL_ENV;
    expect(proxy(req("/")).headers.get("content-security-policy")).not.toContain("upgrade-insecure-requests");
  });
  test("the matcher covers pages and API routes but not Next's static output or plain files", async () => {
    const { config } = await import("../../src/proxy");
    const re = new RegExp(`^${config.matcher[0].replace(/\\\\/g, "\\")}$`);
    for (const yes of ["/", "/shop", "/products/x", "/api/auth/get-session", "/api/health/catalogue", "/admin/login", "/account"]) expect(re.test(yes), yes).toBe(true);
    for (const no of ["/_next/static/chunks/a.js", "/_next/image", "/favicon.ico", "/renders/hero.png", "/products/x-a.png", "/logo.svg"]) expect(re.test(no), no).toBe(false);
  });
  test("development gets the development policy", () => {
    setEnv({ NODE_ENV: "development" });
    expect(proxy(req("/")).headers.get("content-security-policy")).toContain("'unsafe-eval'");
  });
  test("optimistic gate unchanged: private paths without a session cookie redirect; public ones pass", () => {
    setEnv({ NODE_ENV: "production" });
    const r = proxy(req("/account/orders?x=1"));
    expect(r.status).toBe(307);
    expect(new URL(r.headers.get("location")!).pathname).toBe("/login");
    expect(new URL(r.headers.get("location")!).searchParams.get("next")).toBe("/account/orders?x=1");
    expect(proxy(req("/admin/products")).headers.get("location")).toContain("/admin/login");
    expect(proxy(req("/admin/login")).status).toBe(200);
    expect(proxy(req("/shop")).status).toBe(200);
    expect(r.headers.get("content-security-policy")).toBeTruthy();
  });
  test("with a session cookie a private page passes through, uncached", () => {
    setEnv({ NODE_ENV: "production" });
    const res = proxy(req("/checkout", { cookie: "aporia.session_token=x" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });
});
