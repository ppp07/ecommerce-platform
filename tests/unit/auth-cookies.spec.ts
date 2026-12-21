import { expect, test } from "@playwright/test";

import { createAuth } from "../../src/lib/auth/server";
import { resetEnvCache } from "../../src/lib/env";

/**
 * The REAL Better Auth instance (created lazily; no database connection is made until a query runs), built under
 * different environments, to prove what ends up on the session cookie. Values are throwaway constants.
 */
const SECRET = "unit".repeat(10);
const KEYS = ["NODE_ENV", "VERCEL_ENV", "VERCEL_URL", "BETTER_AUTH_URL", "BETTER_AUTH_SECRET", "AUTH_TRUSTED_ORIGINS", "DATABASE_URL", "NEXT_PUBLIC_SITE_URL"];

type Cookie = { name: string; attributes: Record<string, unknown> };
let lastTrusted: string[] = [];
async function sessionCookie(env: Record<string, string>): Promise<Cookie> {
  const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  try {
    for (const k of KEYS) delete process.env[k];
    Object.assign(process.env, { DATABASE_URL: "postgresql://u:p@127.0.0.1:9/none", ...env });
    resetEnvCache();
    const ctx = await createAuth().$context;
    lastTrusted = ctx.trustedOrigins as string[];
    return ctx.authCookies.sessionToken as Cookie;
  } finally {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    resetEnvCache();
  }
}

const PROD = { NODE_ENV: "production", VERCEL_ENV: "production", BETTER_AUTH_SECRET: SECRET, BETTER_AUTH_URL: "https://shop.example.test", NEXT_PUBLIC_SITE_URL: "https://shop.example.test" };

test("production: Secure, HttpOnly, SameSite=Lax, __Secure- prefix, host-only (no Domain)", async () => {
  const c = await sessionCookie(PROD);
  expect(c.name).toBe("__Secure-aporia.session_token");
  expect(c.attributes).toMatchObject({ secure: true, httpOnly: true, sameSite: "lax" });
  expect(c.attributes.domain).toBeUndefined(); // never shared with sibling subdomains
});

test("production without BETTER_AUTH_URL refuses to build auth instead of issuing non-Secure cookies", async () => {
  const env: Record<string, string> = { ...PROD };
  delete env.BETTER_AUTH_URL;
  await expect(sessionCookie(env)).rejects.toThrow(/BETTER_AUTH_URL/);
});

test("production over plain http (non-loopback) refuses to build auth", async () => {
  await expect(sessionCookie({ ...PROD, BETTER_AUTH_URL: "http://shop.example.test" })).rejects.toThrow(/BETTER_AUTH_URL.*https/);
});

test("production without a usable secret refuses to build auth and never falls back to the development secret", async () => {
  const env: Record<string, string> = { ...PROD };
  delete env.BETTER_AUTH_SECRET;
  await expect(sessionCookie(env)).rejects.toThrow(/BETTER_AUTH_SECRET/);
  await expect(sessionCookie({ ...PROD, BETTER_AUTH_SECRET: "too-short" })).rejects.toThrow(/BETTER_AUTH_SECRET/);
});

test("preview deployment: VERCEL_URL is the https base and cookies are Secure", async () => {
  const env: Record<string, string> = { ...PROD, VERCEL_ENV: "preview", VERCEL_URL: "aporia-git-x-team.vercel.app" };
  delete env.BETTER_AUTH_URL;
  const c = await sessionCookie(env);
  expect(c.name).toBe("__Secure-aporia.session_token");
  expect(c.attributes.secure).toBe(true);
});

test("local production over http on loopback (CI, Playwright): non-Secure cookie that the browser will accept", async () => {
  const c = await sessionCookie({ NODE_ENV: "production", BETTER_AUTH_SECRET: SECRET, BETTER_AUTH_URL: "http://localhost:3100" });
  expect(c.name).toBe("aporia.session_token");
  expect(c.attributes).toMatchObject({ secure: false, httpOnly: true, sameSite: "lax" });
});

test("development: works with no URL configured, cookies not Secure", async () => {
  const c = await sessionCookie({});
  expect(c.name).toBe("aporia.session_token");
  expect(c.attributes).toMatchObject({ secure: false, httpOnly: true, sameSite: "lax" });
});

test("trusted origins reach Better Auth validated, and a wildcard cannot in production", async () => {
  await sessionCookie({ ...PROD, AUTH_TRUSTED_ORIGINS: "https://www.example.test/" });
  expect(lastTrusted).toContain("https://www.example.test"); // normalised: no trailing slash
  expect(lastTrusted).toContain("https://shop.example.test"); // the base URL itself
  await expect(sessionCookie({ ...PROD, AUTH_TRUSTED_ORIGINS: "https://*.example.test" })).rejects.toThrow(/AUTH_TRUSTED_ORIGINS/);
});
