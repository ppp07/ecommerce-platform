import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { EnvValidationError, envMode, resolveEnv, validateEnv, type Env } from "../../src/lib/env/validate";

/** A complete, valid strict-production environment. Every value is a fake constant. */
const GOOD: Env = {
  NODE_ENV: "production",
  VERCEL_ENV: "production",
  DATABASE_URL: "postgresql://app:not-a-real-password@db.example.test:5432/app",
  BETTER_AUTH_SECRET: "prod-like-".concat("q".repeat(40)),
  BETTER_AUTH_URL: "https://shop.example.test",
  NEXT_PUBLIC_SITE_URL: "https://shop.example.test",
};
const names = (e: Env) => validateEnv(e).issues.map((i) => i.name);

test.describe("mode", () => {
  test("development unless NODE_ENV is production", () => {
    expect(envMode({})).toBe("development");
    expect(envMode({ NODE_ENV: "test" })).toBe("development");
  });
  test("a loopback production build with no Vercel environment is local-production", () => {
    expect(envMode({ NODE_ENV: "production", BETTER_AUTH_URL: "http://localhost:3100" })).toBe("local-production");
    expect(envMode({ NODE_ENV: "production", BETTER_AUTH_URL: "http://127.0.0.1:3000" })).toBe("local-production");
  });
  test("loopback is never local on Vercel, and a missing URL is never local", () => {
    expect(envMode({ NODE_ENV: "production", VERCEL_ENV: "production", BETTER_AUTH_URL: "http://localhost:3000" })).toBe("production");
    expect(envMode({ NODE_ENV: "production" })).toBe("production");
  });
});

test.describe("development stays easy", () => {
  test("an empty environment is valid and infers nothing unsafe", () => {
    const r = validateEnv({});
    expect(r.ok).toBe(true);
    expect(r.value.auth).toEqual({ baseURL: undefined, useSecureCookies: false, trustedOrigins: [] });
    expect(r.value.siteUrl).toBe("http://localhost:3000");
  });
  test("an http base URL is fine in development and cookies are not Secure", () => {
    const r = validateEnv({ BETTER_AUTH_URL: "http://localhost:3000" });
    expect(r.ok).toBe(true);
    expect(r.value.auth.useSecureCookies).toBe(false);
  });
  test("an https base URL turns Secure cookies on even in development", () => {
    expect(validateEnv({ BETTER_AUTH_URL: "https://dev.example.test" }).value.auth.useSecureCookies).toBe(true);
  });
  test("values that ARE set must still be well formed", () => {
    expect(names({ BETTER_AUTH_URL: "not a url" })).toEqual(["BETTER_AUTH_URL"]);
    expect(names({ DATABASE_URL: "mysql://u:p@h/db" })).toEqual(["DATABASE_URL"]);
    expect(names({ DATABASE_POOL_MAX: "0" })).toEqual(["DATABASE_POOL_MAX"]);
    expect(names({ BETTER_AUTH_SECRET: "short" })).toEqual(["BETTER_AUTH_SECRET"]);
  });
});

test.describe("production requires configuration", () => {
  test("a complete production environment is valid with Secure cookies and a normalised origin", () => {
    const r = validateEnv({ ...GOOD, BETTER_AUTH_URL: "https://shop.example.test/" });
    expect(r.issues).toEqual([]);
    expect(r.value.mode).toBe("production");
    expect(r.value.auth).toEqual({ baseURL: "https://shop.example.test", useSecureCookies: true, trustedOrigins: [] });
  });

  test("every mandatory variable is reported by NAME", () => {
    const got = names({ NODE_ENV: "production", VERCEL_ENV: "production" });
    expect(got).toEqual(expect.arrayContaining(["NEXT_PUBLIC_SITE_URL", "DATABASE_URL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL"]));
  });

  test("each missing variable is reported on its own", () => {
    for (const name of ["DATABASE_URL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "NEXT_PUBLIC_SITE_URL"]) {
      const env = { ...GOOD };
      delete env[name];
      expect(names(env), `without ${name}`).toEqual([name]);
    }
  });

  test("production over plain http is rejected for the base URL, site URL and trusted origins", () => {
    expect(names({ ...GOOD, BETTER_AUTH_URL: "http://shop.example.test" })).toEqual(["BETTER_AUTH_URL"]);
    expect(names({ ...GOOD, NEXT_PUBLIC_SITE_URL: "http://shop.example.test" })).toEqual(["NEXT_PUBLIC_SITE_URL"]);
    expect(names({ ...GOOD, AUTH_TRUSTED_ORIGINS: "http://other.example.test" })).toEqual(["AUTH_TRUSTED_ORIGINS"]);
  });

  test("a loopback address is rejected on a Vercel production deployment", () => {
    const got = names({ ...GOOD, BETTER_AUTH_URL: "http://localhost:3000", NEXT_PUBLIC_SITE_URL: "https://localhost" });
    expect(got).toEqual(expect.arrayContaining(["BETTER_AUTH_URL", "NEXT_PUBLIC_SITE_URL"]));
  });

  test("VERCEL_URL is NOT a production fallback; it is used only for previews", () => {
    const noUrl = { ...GOOD };
    delete noUrl.BETTER_AUTH_URL;
    expect(names({ ...noUrl, VERCEL_URL: "aporia-abc123.vercel.app" })).toEqual(["BETTER_AUTH_URL"]);
    const preview = validateEnv({ ...noUrl, VERCEL_ENV: "preview", VERCEL_URL: "aporia-abc123.vercel.app" });
    expect(preview.issues).toEqual([]);
    expect(preview.value.auth.baseURL).toBe("https://aporia-abc123.vercel.app");
    expect(preview.value.auth.useSecureCookies).toBe(true);
  });

  test("preview: no NEXT_PUBLIC_SITE_URL needed, branch alias trusted; production still requires the site URL", () => {
    const rest: Record<string, string | undefined> = { ...GOOD };
    delete rest.NEXT_PUBLIC_SITE_URL;
    delete rest.BETTER_AUTH_URL;
    const preview = validateEnv({ ...rest, VERCEL_ENV: "preview", VERCEL_URL: "aporia-abc123.vercel.app", VERCEL_BRANCH_URL: "aporia-git-feat-x.vercel.app" });
    expect(preview.issues).toEqual([]);
    expect(preview.value.auth.trustedOrigins).toContain("https://aporia-git-feat-x.vercel.app");
    const prod = validateEnv({ ...rest, VERCEL_ENV: "production", VERCEL_URL: "aporia-abc123.vercel.app", VERCEL_BRANCH_URL: "aporia-git-feat-x.vercel.app" });
    expect(prod.issues.map((x) => x.name)).toContain("NEXT_PUBLIC_SITE_URL");
    expect(prod.value.auth.trustedOrigins).not.toContain("https://aporia-git-feat-x.vercel.app");
  });

  test("an explicit BETTER_AUTH_URL beats VERCEL_URL on a preview", () => {
    const r = validateEnv({ ...GOOD, VERCEL_ENV: "preview", VERCEL_URL: "aporia-abc123.vercel.app" });
    expect(r.value.auth.baseURL).toBe("https://shop.example.test");
  });

  test("base URLs with credentials, paths, queries or other schemes are rejected", () => {
    for (const bad of ["https://user:pw@shop.example.test", "https://shop.example.test/app", "https://shop.example.test/?a=1", "ftp://shop.example.test", "shop.example.test", "javascript:alert(1)"]) {
      expect(names({ ...GOOD, BETTER_AUTH_URL: bad }), bad).toEqual(["BETTER_AUTH_URL"]);
    }
  });

  test("placeholder and development secrets are refused in strict production but short ones everywhere in production", () => {
    for (const s of ["dev-only-".concat("0".repeat(40)), "e2e-only-".concat("e".repeat(40)), "please-change-me-".concat("0".repeat(30)), "replace-me-".concat("0".repeat(30))]) {
      expect(names({ ...GOOD, BETTER_AUTH_SECRET: s }), s).toEqual(["BETTER_AUTH_SECRET"]);
    }
    expect(names({ ...GOOD, BETTER_AUTH_SECRET: "x".repeat(31) })).toEqual(["BETTER_AUTH_SECRET"]);
  });

  test("DATABASE_URL must be a postgres URL", () => {
    expect(names({ ...GOOD, DATABASE_URL: "http://db.example.test" })).toEqual(["DATABASE_URL"]);
    expect(names({ ...GOOD, DATABASE_URL: "postgres://u:p@db.example.test/app" })).toEqual([]);
  });
});

test.describe("local production (CI, `pnpm start`, Playwright) keeps working", () => {
  const LOCAL: Env = { NODE_ENV: "production", BETTER_AUTH_SECRET: "e2e-only-".concat("e".repeat(40)), BETTER_AUTH_URL: "http://localhost:3100", EMAIL_OUTBOX: "1" };
  test("http on loopback is accepted, with host-only non-Secure cookies, and no database is mandatory", () => {
    const r = validateEnv(LOCAL);
    expect(r.issues).toEqual([]);
    expect(r.value.mode).toBe("local-production");
    expect(r.value.auth.useSecureCookies).toBe(false);
  });
  test("but the secret must still be at least 32 characters", () => {
    expect(names({ ...LOCAL, BETTER_AUTH_SECRET: "short" })).toEqual(["BETTER_AUTH_SECRET"]);
    const noSecret = { ...LOCAL };
    delete noSecret.BETTER_AUTH_SECRET;
    expect(names(noSecret)).toEqual(["BETTER_AUTH_SECRET"]);
  });
  test("https on a loopback address still gets Secure cookies", () => {
    expect(validateEnv({ ...LOCAL, BETTER_AUTH_URL: "https://localhost:3100" }).value.auth.useSecureCookies).toBe(true);
  });
  test("a SOC-Lite mock on loopback over http is allowed (the soc test suite)", () => {
    expect(names({ ...LOCAL, SOC_LITE_URL: "http://127.0.0.1:18991", SOC_LITE_API_KEY: "k".repeat(24) })).toEqual([]);
  });
});

test.describe("trusted origins", () => {
  test("valid origins are normalised and kept", () => {
    const r = validateEnv({ ...GOOD, AUTH_TRUSTED_ORIGINS: "https://www.example.test/, https://admin.example.test" });
    expect(r.issues).toEqual([]);
    expect(r.value.auth.trustedOrigins).toEqual(["https://www.example.test", "https://admin.example.test"]);
  });
  test("wildcards are refused in production (every subdomain would be trusted) but allowed in development", () => {
    expect(names({ ...GOOD, AUTH_TRUSTED_ORIGINS: "https://*.example.test" })).toEqual(["AUTH_TRUSTED_ORIGINS"]);
    expect(names({ ...GOOD, AUTH_TRUSTED_ORIGINS: "*" })).toEqual(["AUTH_TRUSTED_ORIGINS"]);
    expect(validateEnv({ AUTH_TRUSTED_ORIGINS: "http://*.localhost:3000" }).ok).toBe(true);
  });
  test("paths, credentials and non-http schemes are refused", () => {
    for (const bad of ["https://a.example.test/path", "https://u:p@a.example.test", "javascript:alert(1)", "a.example.test"]) {
      expect(names({ ...GOOD, AUTH_TRUSTED_ORIGINS: bad }), bad).toEqual(["AUTH_TRUSTED_ORIGINS"]);
    }
  });
});

test.describe("browser-exposed variables", () => {
  test("a NEXT_PUBLIC_ name that looks like a secret is an error", () => {
    for (const name of ["NEXT_PUBLIC_API_KEY", "NEXT_PUBLIC_AUTH_SECRET", "NEXT_PUBLIC_DATABASE_URL", "NEXT_PUBLIC_RESEND_TOKEN"]) {
      expect(names({ [name]: "x" }), name).toEqual([name]);
    }
  });
  test("NEXT_PUBLIC_SITE_URL is the one allowed public variable", () => {
    expect(validateEnv({ NEXT_PUBLIC_SITE_URL: "https://shop.example.test" }).ok).toBe(true);
    expect(names({ NEXT_PUBLIC_SITE_URL: "https://shop.example.test/x" })).toEqual(["NEXT_PUBLIC_SITE_URL"]);
  });
  test("no client component imports the env module or reads a server variable", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) {
          if (entry !== "generated") walk(path);
        } else if (/\.(ts|tsx)$/.test(entry)) {
          const text = readFileSync(path, "utf8");
          if (!/^\s*["']use client["']/m.test(text.slice(0, 300))) continue;
          if (/lib\/env|lib\/db|auth\/server/.test(text)) offenders.push(`${path}: imports server configuration`);
          for (const m of text.matchAll(/process\.env\.([A-Z0-9_]+)/g)) if (!m[1].startsWith("NEXT_PUBLIC_") && m[1] !== "NODE_ENV") offenders.push(`${path}: reads ${m[1]}`);
        }
      }
    };
    walk(join(__dirname, "../../src"));
    expect(offenders).toEqual([]);
  });
});

test.describe("feature-dependent configuration", () => {
  test("email: one of key/sender without the other is an error in production, a warning in development", () => {
    expect(names({ ...GOOD, RESEND_API_KEY: "re_fake_key" })).toEqual(["EMAIL_FROM"]);
    expect(names({ ...GOOD, EMAIL_FROM: "orders@shop.example.test" })).toEqual(["RESEND_API_KEY"]);
    const dev = validateEnv({ RESEND_API_KEY: "re_fake_key" });
    expect(dev.ok).toBe(true);
    expect(dev.warnings.map((w) => w.name)).toEqual(["EMAIL_FROM"]);
  });
  test("email: both set resolves to resend; neither is allowed but warned in production", () => {
    expect(validateEnv({ ...GOOD, RESEND_API_KEY: "re_fake_key", EMAIL_FROM: "Shop <orders@shop.example.test>" }).value.email).toBe("resend");
    const none = validateEnv(GOOD);
    expect(none.ok).toBe(true);
    expect(none.value.email).toBe("none");
    expect(none.warnings.map((w) => w.name)).toContain("RESEND_API_KEY");
  });
  test("email: malformed sender and the file outbox are rejected in production", () => {
    expect(names({ ...GOOD, RESEND_API_KEY: "k", EMAIL_FROM: "not-an-address" })).toEqual(["EMAIL_FROM"]);
    expect(names({ ...GOOD, EMAIL_OUTBOX: "1" })).toEqual(["EMAIL_OUTBOX"]);
  });
  test("SOC-Lite: unset is fine; half-configured, insecure or secretless is not (in production)", () => {
    expect(validateEnv(GOOD).ok).toBe(true);
    const url = "https://soc.example.test";
    const key = "k".repeat(24);
    expect(names({ ...GOOD, SOC_LITE_URL: url })).toEqual(["SOC_LITE_API_KEY"]);
    expect(names({ ...GOOD, SOC_LITE_API_KEY: key })).toEqual(["SOC_LITE_URL"]);
    expect(names({ ...GOOD, SOC_LITE_URL: "http://soc.example.test", SOC_LITE_API_KEY: key, SOC_PSEUDONYM_SECRET: "p".repeat(32) })).toEqual(["SOC_LITE_URL"]);
    expect(names({ ...GOOD, SOC_LITE_URL: url, SOC_LITE_API_KEY: key })).toEqual(["SOC_PSEUDONYM_SECRET"]);
    expect(names({ ...GOOD, SOC_LITE_URL: url, SOC_LITE_API_KEY: key, SOC_PSEUDONYM_SECRET: "p".repeat(32) })).toEqual([]);
    expect(names({ ...GOOD, SOC_LITE_URL: "https://u:p@soc.example.test", SOC_LITE_API_KEY: key, SOC_PSEUDONYM_SECRET: "p".repeat(32) })).toEqual(["SOC_LITE_URL"]);
  });
  test("SOC-Lite: explicitly disabled means its settings are not validated", () => {
    expect(names({ ...GOOD, SOC_LITE_ENABLED: "0", SOC_LITE_URL: "http://soc.example.test" })).toEqual([]);
  });
  test("CRON_SECRET shorter than 16 characters is an error in production (the drain would stay disabled silently)", () => {
    expect(names({ ...GOOD, CRON_SECRET: "short" })).toEqual(["CRON_SECRET"]);
    expect(names({ ...GOOD, CRON_SECRET: "c".repeat(16) })).toEqual([]);
  });
});

test.describe("errors never print values", () => {
  const CANARIES = ["canary1".repeat(4), "canary2".repeat(4), "canary3".repeat(4), "canary4".repeat(4)];
  test("the thrown message and every issue name variables and reasons only", () => {
    const env: Env = {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      DATABASE_URL: `mysql://user:${CANARIES[0]}@db.example.test/app`,
      BETTER_AUTH_SECRET: CANARIES[1],
      BETTER_AUTH_URL: `http://user:${CANARIES[2]}@shop.example.test`,
      RESEND_API_KEY: CANARIES[3],
      CRON_SECRET: CANARIES[2],
      NEXT_PUBLIC_API_KEY: CANARIES[3],
    };
    let thrown: unknown;
    try {
      resolveEnv(env);
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(EnvValidationError);
    // What may be printed or logged: the message, the issues and the warnings (never the resolved `value`, which holds the database URL).
    const r = validateEnv(env);
    const text = JSON.stringify({ message: (thrown as Error).message, issues: (thrown as EnvValidationError).issues, again: r.issues, warnings: r.warnings });
    for (const canary of CANARIES) expect(text).not.toContain(canary);
    expect((thrown as Error).message).toContain("DATABASE_URL");
    expect((thrown as Error).message).toContain("BETTER_AUTH_SECRET");
  });
});
