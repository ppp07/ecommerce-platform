import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { expect, test } from "@playwright/test";

/**
 * Day 39 / F1: a production build must not need a reachable, migrated or seeded database (or any secret).
 *
 * HERMETIC: the project is copied to a throwaway directory WITHOUT any `.env*` file, `.git`, `.next`, `.data` or
 * credentials, and every command runs with a minimal environment (PATH and HOME plus what the scenario sets). So the
 * developer's own `.env.local` can never leak a real database into these builds, and nothing here can reach one:
 * the "database" is a closed loopback port. Nothing is read from or written to the real repository.
 */
const ROOT = resolve(__dirname, "../..");
const SKIP_TOP_LEVEL = new Set(["node_modules", ".next", ".git", ".data", ".neon", ".mcp.json", "test-results", "playwright-report", "tsconfig.tsbuildinfo", ".vercel"]);

const CANARY_SECRET = "canary".repeat(8);
const CANARY_DB_PASSWORD = "dbcanary".repeat(3);
const UNREACHABLE_DB = `postgresql://aporia_build:${CANARY_DB_PASSWORD}@127.0.0.1:9/does_not_exist`; // port 9: nothing listens

let work = "";

function baseEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: Record<string, string | undefined> = { PATH: process.env.PATH, HOME: process.env.HOME, ...extra };
  if (process.env.CI) env.CI = process.env.CI;
  for (const k of ["COREPACK_HOME", "npm_config_store_dir", "PNPM_HOME", "XDG_CACHE_HOME", "LANG"]) if (process.env[k]) env[k] = process.env[k];
  return env as NodeJS.ProcessEnv;
}

function prepareWorkdir(): string {
  const dir = mkdtempSync(join(tmpdir(), "aporia-build-"));
  cpSync(ROOT, dir, {
    recursive: true,
    filter: (src) => {
      const rel = src.slice(ROOT.length + 1);
      if (!rel) return true;
      const top = rel.split("/")[0];
      if (SKIP_TOP_LEVEL.has(top)) return false;
      if (/(^|\/)\.env(\.|$)/.test(rel) && !rel.endsWith(".env.example")) return false; // no real env file ever enters the copy
      return true;
    },
  });
  // Dependencies are cloned (copy-on-write where the filesystem allows) rather than symlinked: Turbopack refuses
  // a node_modules that points outside the project root.
  const args = process.platform === "darwin" ? ["-cR"] : ["-a", "--reflink=auto"];
  execFileSync("cp", [...args, join(ROOT, "node_modules"), join(dir, "node_modules")]);
  expect(readdirSync(dir).filter((f) => /^\.env(\.|$)/.test(f) && f !== ".env.example")).toEqual([]);
  return dir;
}

function build(env: Record<string, string>): { code: number; output: string } {
  rmSync(join(work, ".next"), { recursive: true, force: true });
  try {
    const out = execFileSync("pnpm", ["build"], { cwd: work, env: baseEnv(env), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 420_000 });
    return { code: 0, output: out };
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string };
    return { code: err.status ?? 1, output: `${err.stdout ?? ""}${err.stderr ?? ""}` };
  }
}

/** Every file under .next except the build cache, as text, for canary searches. */
function buildOutputContaining(needle: string): string[] {
  const hits: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      if (dir === join(work, ".next") && entry === "cache") continue;
      const path = join(dir, entry);
      const st = statSync(path);
      if (st.isDirectory()) walk(path);
      else if (st.size < 20_000_000 && readFileSync(path).includes(needle)) hits.push(path.slice(work.length + 1));
    }
  };
  walk(join(work, ".next"));
  return hits;
}

const freePort = () =>
  new Promise<number>((res, rej) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => res(port));
    });
    s.on("error", rej);
  });

function startServer(port: number, env: Record<string, string>) {
  const child: ChildProcess = spawn("pnpm", ["exec", "next", "start", "-p", String(port)], { cwd: work, env: baseEnv(env), stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  child.stdout?.on("data", (d) => (log += d));
  child.stderr?.on("data", (d) => (log += d));
  return { child, log: () => log };
}

async function waitFor(url: string, ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      await fetch(url, { signal: AbortSignal.timeout(2_000) });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  throw new Error(`server did not answer at ${url}`);
}

test.describe.configure({ mode: "serial" });
test.beforeAll(() => {
  work = prepareWorkdir();
});
test.afterAll(() => {
  if (work) rmSync(work, { recursive: true, force: true });
});

test("the copy contains no environment file", () => {
  expect(existsSync(join(work, ".env.local"))).toBe(false);
  expect(existsSync(join(work, ".env"))).toBe(false);
  expect(existsSync(join(work, ".git"))).toBe(false);
});

test("build succeeds with NO environment variables at all (no database, no secrets, no URLs)", () => {
  const r = build({});
  expect(r.output.slice(-3000)).not.toMatch(/DATABASE_URL is not set|BETTER_AUTH_SECRET|P1001|Can't reach database/);
  expect(r.code, r.output.slice(-3000)).toBe(0);
  expect(existsSync(join(work, ".next/BUILD_ID"))).toBe(true);
});

test("build succeeds with an UNREACHABLE database configured, and no secret or database credential reaches the output", () => {
  const r = build({ DATABASE_URL: UNREACHABLE_DB, DATABASE_URL_UNPOOLED: UNREACHABLE_DB, BETTER_AUTH_SECRET: CANARY_SECRET });
  expect(r.output.slice(-3000)).not.toMatch(/P1001|Can't reach database|ECONNREFUSED/);
  expect(r.code, r.output.slice(-3000)).toBe(0);
  expect(buildOutputContaining(CANARY_SECRET)).toEqual([]);
  expect(buildOutputContaining(CANARY_DB_PASSWORD)).toEqual([]);
  expect(r.output).not.toContain(CANARY_SECRET);
  expect(r.output).not.toContain(CANARY_DB_PASSWORD);
});

test("the build pre-renders no catalogue content: nothing is baked from a database or from the seed", () => {
  const manifest = JSON.parse(readFileSync(join(work, ".next/prerender-manifest.json"), "utf8")) as { routes: Record<string, unknown>; dynamicRoutes: Record<string, unknown> };
  // Only framework files that never show the catalogue may be static. (Since Day 40 the 404 page is dynamic too, so the
  // Content-Security-Policy nonce can be stamped on its scripts; `/_global-error`, shown only if the root layout itself
  // crashes, stays static and cannot hydrate under the policy: documented in docs/DAY-40-REPORT.md.)
  expect(Object.keys(manifest.routes).sort()).toEqual(["/_global-error", "/favicon.ico"]);
  // No pre-rendered product page: the only dynamic route has no build-time params.
  const appDir = join(work, ".next/server/app");
  for (const path of ["products", "shop.html", "index.html", "collections"]) {
    const p = join(appDir, path);
    if (existsSync(p) && statSync(p).isDirectory()) expect(readdirSync(p).filter((f) => f.endsWith(".html")), path).toEqual([]);
    else expect(existsSync(p), path).toBe(false);
  }
  // And no pre-rendered HTML anywhere contains a seed product.
  const htmlWithSeed: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      if (statSync(p).isDirectory()) walk(p);
      else if (e.endsWith(".html") && readFileSync(p, "utf8").includes("wireless-anc-headphones")) htmlWithSeed.push(p);
    }
  };
  walk(appDir);
  expect(htmlWithSeed).toEqual([]);
});

test("at RUNTIME the unreachable database fails loudly: no seed data, no fake 200, and the credential is not echoed", async () => {
  const port = await freePort();
  const srv = startServer(port, { NODE_ENV: "production", BETTER_AUTH_SECRET: CANARY_SECRET, BETTER_AUTH_URL: `http://localhost:${port}`, DATABASE_URL: UNREACHABLE_DB, EMAIL_OUTBOX: "1" });
  try {
    await waitFor(`http://127.0.0.1:${port}/api/auth/ok`, 60_000);
    for (const path of ["/shop", "/products/wireless-anc-headphones", "/"]) {
      const res = await fetch(`http://127.0.0.1:${port}${path}`, { signal: AbortSignal.timeout(60_000) });
      const body = await res.text();
      expect(res.status, path).toBeGreaterThanOrEqual(500);
      expect(body, path).not.toContain("Wireless ANC headphones");
      expect(body, path).not.toContain(CANARY_DB_PASSWORD);
    }
    const health = await fetch(`http://127.0.0.1:${port}/api/health/catalogue`, { signal: AbortSignal.timeout(60_000) });
    expect(health.status).toBeGreaterThanOrEqual(500);
    expect(await health.text()).not.toContain(CANARY_DB_PASSWORD);
    // Liveness stays 200 whatever the database does; readiness reports 503 with coarse states and no credential.
    const live = await fetch(`http://127.0.0.1:${port}/api/health/live`);
    expect([live.status, await live.json()]).toEqual([200, { status: "ok" }]);
    const ready = await fetch(`http://127.0.0.1:${port}/api/health/ready`, { signal: AbortSignal.timeout(15_000) });
    const readyText = await ready.text();
    expect(ready.status).toBe(503);
    expect(JSON.parse(readyText)).toMatchObject({ status: "unready", checks: { environment: "ok" } });
    expect(["fail", "timeout"]).toContain(JSON.parse(readyText).checks.database);
    expect(readyText).not.toContain(CANARY_DB_PASSWORD);
    // A private page without a session must still redirect (the optimistic gate needs no database).
    const account = await fetch(`http://127.0.0.1:${port}/account`, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
    expect([307, 308]).toContain(account.status);
    expect(account.headers.get("location") ?? "").toContain("/login");
  } finally {
    srv.child.kill("SIGTERM");
  }
  // They must fail BECAUSE the database is unreachable, not because a route was mis-declared as static.
  expect(srv.log()).not.toContain("DYNAMIC_SERVER_USAGE");
  expect(srv.log()).toMatch(/ECONNREFUSED|P1001|Can't reach database|connect/i);
  expect(srv.log()).not.toContain(CANARY_SECRET);
});

test("a strict production server with missing configuration reports the variables by name and fails closed on every request", async () => {
  const port = await freePort();
  const srv = startServer(port, { NODE_ENV: "production", VERCEL_ENV: "production", BETTER_AUTH_SECRET: CANARY_SECRET });
  try {
    // Next logs an instrumentation failure and keeps listening, so the guarantee is per request: nothing is served.
    await waitFor(`http://127.0.0.1:${port}/api/health/catalogue`, 60_000);
    const live = await fetch(`http://127.0.0.1:${port}/api/health/live`);
    expect(live.status).toBe(200); // the process is alive even though it must not serve
    const ready = await fetch(`http://127.0.0.1:${port}/api/health/ready`);
    const readyText = await ready.text();
    expect(ready.status).toBe(503);
    expect(JSON.parse(readyText).checks.environment).toBe("fail");
    for (const name of ["BETTER_AUTH", "DATABASE_URL", "NEXT_PUBLIC", CANARY_SECRET]) expect(readyText).not.toContain(name); // which variable is for the log, not the response
    for (const path of ["/shop", "/", "/api/auth/get-session", "/api/health/catalogue"]) {
      const res = await fetch(`http://127.0.0.1:${port}${path}`, { signal: AbortSignal.timeout(60_000) });
      const body = await res.text();
      expect(res.status, path).toBeGreaterThanOrEqual(500);
      expect(body, path).not.toContain("Wireless ANC headphones"); // no seed catalogue from a misconfigured production server
      expect(body, path).not.toContain(CANARY_SECRET);
    }
  } finally {
    srv.child.kill("SIGTERM");
  }
  const log = srv.log();
  for (const name of ["BETTER_AUTH_URL", "DATABASE_URL", "NEXT_PUBLIC_SITE_URL"]) expect(log, `log names ${name}`).toContain(name);
  expect(log).not.toContain(CANARY_SECRET);
});
