import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { expect, test, type Browser } from "@playwright/test";

import { PASSWORD, newContext, registerVerified, roleContext, signIn } from "../helpers/auth";
import { cleanupTestData, randomIp, testDb } from "../helpers/db";
import { makeProduct, seedAddress, seedCart } from "../helpers/shop";
import { hydrated } from "../helpers/ui";
import { buildSecurityEvent } from "../../src/lib/security-events";
import { sendBatch } from "../../src/lib/soc/client";
import { socConfig } from "../../src/lib/soc/config";

/**
 * END-TO-END against a REAL SOC-Lite (no mock receiver): APORIA (production build, started by hand so its log can be
 * inspected) delivers events to SOC-Lite's real ingestion API; the tests read them back through SOC-Lite's own events API,
 * run its real detection and read the alerts. Needs the throwaway stack from docs/SOC-LITE-LOCAL.md, section "End-to-end".
 * Secrets are read from files and never printed or asserted into messages.
 */
const E = process.env;
test.skip(!E.PW_SOC_E2E, "run with PW_SOC_E2E=1 against the throwaway SOC-Lite stack (see docs/SOC-LITE-LOCAL.md)");
test.describe.configure({ mode: "serial" });

const SOC = E.SOC_E2E_URL ?? "http://127.0.0.1:18090";
const file = (name: string) => readFileSync(E[name] ?? "", "utf8").trim();
const compose = (...args: string[]) => execFileSync("docker", ["compose", "-p", E.SOC_E2E_PROJECT ?? "aporia-soc-e2e", "--env-file", E.SOC_E2E_ENV_FILE ?? "", ...args], { cwd: E.SOC_E2E_DIR, stdio: "pipe", encoding: "utf8" });

type SocEvent = { id: string; category: string; outcome: string; severity: string; source_app: string; metadata: Record<string, unknown> };
type Alert = { rule_key: string; severity: string; count: number; title: string; evidence_event_ids: string[]; entities?: { ips?: string[] } };
type Json = Record<string, unknown>;
const emails: string[] = [];
let token = "";
const api = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await fetch(`${SOC}/api/v1${path}`, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Json };
};
const admin = (method: string, path: string, body?: unknown) => api(method, path, body, { authorization: `Bearer ${token}` });
const events = async (q: Record<string, string>) => {
  const r = await admin("GET", `/events?${new URLSearchParams({ limit: "200", ...q })}`);
  expect(r.status).toBe(200);
  return r.json.items as SocEvent[];
};
const waitForEvents = (q: Record<string, string>, n: number, timeout = 60_000) => expect.poll(async () => (await events(q)).length, { timeout, message: JSON.stringify(q) }).toBeGreaterThanOrEqual(n);
const detect = async () => {
  const run = await admin("POST", "/detection/run");
  expect(run.status).toBe(200);
  return run.json;
};
const alertsFor = async (ip: string) => ((await admin("GET", "/alerts?limit=100")).json.items as Alert[]).filter((a) => a.entities?.ips?.includes(ip));
const ipCtx = async (browser: Browser) => {
  const ip = randomIp();
  return { ip, ctx: await newContext(browser, { "x-forwarded-for": ip }) };
};

test.beforeAll(async () => {
  const login = await api("POST", "/auth/login", { username: "e2eadmin", password: file("SOC_E2E_ADMIN_FILE") });
  expect(login.status).toBe(200);
  token = String(login.json.access_token);
});
test.afterAll(() => cleanupTestData());

test("events from real APORIA workflows are accepted by SOC-Lite and visible in its events API", async ({ browser }) => {
  test.setTimeout(240_000);
  const { ip, ctx } = await ipCtx(browser);
  const page = await ctx.newPage();
  const email = await registerVerified(page);
  emails.push(email);
  await waitForEvents({ source_ip: ip, action: "account_registered" }, 1);
  await waitForEvents({ source_ip: ip, action: "email_verified" }, 1);

  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  for (let i = 0; i < 5; i++) {
    const res = await ctx.request.post("/api/auth/sign-in/email", { data: { email, password: `wrong-password-${i}` }, headers: { origin: "http://localhost:3100" } });
    expect(res.status()).toBe(401);
  }
  await waitForEvents({ source_ip: ip, action: "login", outcome: "failure" }, 5);
  const failures = await events({ source_ip: ip, action: "login", outcome: "failure" });
  for (const e of failures) {
    expect(e).toMatchObject({ category: "authentication", outcome: "failure", source_app: "aporia-web", severity: "low" });
    expect(e.metadata).toMatchObject({ environment: "test", reason: "invalid_credentials", status_code: 401, method: "POST", path: "/api/auth/sign-in/email" });
    expect(e.metadata.username).toMatch(/^acct-[0-9a-f]{16}$/);
  }
  expect(new Set(failures.map((e) => e.id)).size, "each attempt is stored once").toBe(5);

  // Detection on the REAL rule set: five failures from one address is auth.repeated_failed_login.
  const run = await detect();
  const alert = (await alertsFor(ip)).find((a) => a.rule_key === "auth.repeated_failed_login");
  if (!alert) throw new Error(`no auth.repeated_failed_login alert after a run of ${JSON.stringify(run)}`);
  expect(alert, `alerts for the test address after a run of ${JSON.stringify(run)}`).toBeTruthy();
  expect(alert.count).toBeGreaterThanOrEqual(5);
  expect(alert.evidence_event_ids.length).toBeGreaterThanOrEqual(5);
  console.log(`EVIDENCE detection: rule=${alert.rule_key} severity=${alert.severity} count=${alert.count} title="${alert.title}"`);

  // The window of APORIA's own limiter (5 per minute) passes, then a real sign-in succeeds and is stored with the same handle.
  await page.waitForTimeout(62_000);
  await signIn(page, email, PASSWORD);
  await expect(page).toHaveURL(/\/account/);
  await waitForEvents({ source_ip: ip, action: "login", outcome: "success" }, 1);
  const [ok] = await events({ source_ip: ip, action: "login", outcome: "success" });
  expect(ok.metadata.username).toBe(failures[0].metadata.username);
  console.log(`EVIDENCE correlation: success and failure share one handle (${String(ok.metadata.username).slice(0, 9)}…)`);

  // Authorization events: ten refusals of a customer on /admin reach access.repeated_denied.
  for (let i = 0; i < 10; i++) expect((await page.goto("/admin"))?.status()).toBe(404);
  await waitForEvents({ source_ip: ip, action: "admin_access_denied" }, 10);
  const denied = (await events({ source_ip: ip, action: "admin_access_denied" }))[0];
  expect(denied).toMatchObject({ category: "web", outcome: "failure", source_app: "aporia-admin" });
  await detect();
  const deniedAlert = (await alertsFor(ip)).find((a) => a.rule_key === "access.repeated_denied");
  if (!deniedAlert) throw new Error("no access.repeated_denied alert");
  console.log(`EVIDENCE detection: rule=${deniedAlert.rule_key} severity=${deniedAlert.severity} count=${deniedAlert.count}`);
  await ctx.close();
});

test("an invalid or missing key is rejected by SOC-Lite and APORIA holds instead of hammering", async () => {
  const probe = buildSecurityEvent("integration_check", { ctx: { ip: randomIp() } });
  if (!probe.ok) throw new Error("build");
  const body = { events: [probe.event] };
  const bad = await api("POST", "/ingest/events", body, { "x-api-key": "not-a-real-key-0123456789abcdef" });
  const none = await api("POST", "/ingest/events", body);
  expect([bad.status, none.status]).toEqual([401, 401]);
  const cfg = { ...socConfig({ SOC_LITE_URL: SOC, SOC_LITE_API_KEY: "not-a-real-key-0123456789abcdef" } as unknown as NodeJS.ProcessEnv), enabled: true };
  const out = await sendBatch(cfg, [probe.event]);
  expect(out.kind).toBe("hold");
  expect(await events({ source_ip: probe.event.source_ip }), "a rejected event is not stored").toHaveLength(0);
  console.log("EVIDENCE auth: wrong key -> 401, no key -> 401, APORIA outcome=hold, nothing stored");
});

test("duplicate delivery is safe: the same event id is stored once", async () => {
  const ip = randomIp();
  const built = buildSecurityEvent("login_failed", { ctx: { ip, userAgent: "e2e" }, attemptedEmail: "dup@aporia-test.example" });
  if (!built.ok) throw new Error("build");
  const key = file("SOC_E2E_KEY_FILE");
  const send = () => api("POST", "/ingest/events", { events: [built.event] }, { "x-api-key": key });
  const first = await send();
  const second = await send();
  expect([first.status, second.status]).toEqual([201, 201]);
  expect(first.json).toMatchObject({ accepted: 1, duplicates: 0, rejected: 0, failed: 0 });
  expect(second.json).toMatchObject({ accepted: 0, duplicates: 1, rejected: 0, failed: 0 });
  expect(await events({ source_ip: ip })).toHaveLength(1);
  // A batch with one bad event: the good one is stored, the bad one is named, nothing is claimed that did not happen.
  const bad = { ...built.event, severity: "catastrophic", fingerprint: `${built.fingerprint}-b` };
  const good = buildSecurityEvent("login_failed", { ctx: { ip }, attemptedEmail: "dup2@aporia-test.example" });
  if (!good.ok) throw new Error("build");
  const mixed = await api("POST", "/ingest/events", { events: [good.event, bad] }, { "x-api-key": key });
  expect(mixed.status).toBe(207);
  expect(mixed.json).toMatchObject({ accepted: 1, rejected: 1 });
  console.log(`EVIDENCE duplicates: first=${JSON.stringify({ accepted: first.json.accepted, duplicates: first.json.duplicates })} second=${JSON.stringify({ accepted: second.json.accepted, duplicates: second.json.duplicates })} stored=1; mixed batch -> 207 accepted=1 rejected=1`);
});

test("SOC-Lite downtime does not break registration, login or checkout; queued events are delivered once it is back", async ({ browser }) => {
  test.setTimeout(420_000);
  const { ip, ctx } = await ipCtx(browser);
  const page = await ctx.newPage();
  compose("stop", "backend");
  try {
    const t0 = Date.now();
    const email = await registerVerified(page);
    emails.push(email);
    await page.goto("/account");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await signIn(page, email, "wrong-password-while-down");
    await expect(page.locator("p[role=alert]")).toBeVisible(); // let the refused request finish before navigating away
    await signIn(page, email, PASSWORD);
    await expect(page).toHaveURL(/\/account/);
    const product = await makeProduct({ stock: 3, pricePaise: 50_000 });
    await seedAddress(email);
    await seedCart(email, [{ productId: product, quantity: 1 }]);
    await page.goto("/checkout");
    const place = page.getByRole("button", { name: /Place test order/ });
    await hydrated(place);
    await place.click();
    await expect(page).toHaveURL(/\/checkout\/confirmation\//);
    console.log(`EVIDENCE downtime: register+verify+login(2)+checkout completed in ${Math.round((Date.now() - t0) / 1000)}s with SOC-Lite stopped`);

    const db = testDb();
    await expect.poll(() => db.securityEventOutbox.count({ where: { sourceIp: ip, status: "PENDING" } }), { timeout: 60_000 }).toBeGreaterThanOrEqual(4).catch(async (e) => {
      console.log("QUEUED", JSON.stringify((await db.securityEventOutbox.findMany({ where: { sourceIp: ip }, select: { action: true, status: true } })).map((r) => `${r.action}:${r.status}`)));
      throw e;
    });
    expect(await db.securityEventOutbox.count({ where: { sourceIp: ip, status: "SENT" } })).toBe(0);
  } finally {
    compose("start", "backend");
  }
  await expect.poll(async () => (await fetch(`${SOC}/health`).catch(() => ({ status: 0 }))).status, { timeout: 90_000 }).toBe(200);

  // The drain endpoint is how a scheduler (or an operator) re-delivers; it needs the cron secret.
  const cron = file("SOC_E2E_CRON_FILE");
  const drain = (auth?: string) => fetch("http://localhost:3100/api/internal/soc/drain", { method: "POST", headers: auth ? { authorization: auth } : {} });
  expect((await drain()).status).toBe(401);
  expect((await drain("Bearer wrong-secret-wrong-secret-wrong")).status).toBe(401);
  const db = testDb();
  const delivered = async () => {
    await db.securityEventOutbox.updateMany({ where: { sourceIp: ip, status: "PENDING" }, data: { nextAttemptAt: new Date(Date.now() - 1000) } }); // skip the backoff wait
    const res = await drain(`Bearer ${cron}`);
    expect(res.status).toBe(200);
    return db.securityEventOutbox.count({ where: { sourceIp: ip, status: "SENT" } });
  };
  await expect.poll(delivered, { timeout: 120_000, intervals: [3_000] }).toBeGreaterThanOrEqual(4);
  expect(await db.securityEventOutbox.count({ where: { sourceIp: ip, status: { in: ["PENDING", "DEAD"] } } })).toBe(0);
  const stored = await events({ source_ip: ip });
  const sentRows = await db.securityEventOutbox.count({ where: { sourceIp: ip, status: "SENT" } });
  expect(stored.length, "every queued event stored exactly once").toBe(sentRows);
  console.log(`EVIDENCE recovery: ${sentRows} queued events delivered after restart, ${stored.length} stored in SOC-Lite (no duplicates)`);
  await ctx.close();
});

test("health route is staff-only and exposes no secrets; the drain route stays closed without the cron secret", async ({ browser }) => {
  const anon = await newContext(browser);
  expect((await anon.request.get("/api/admin/soc/health")).status()).toBe(401);
  const cust = await roleContext(browser, "CUSTOMER");
  expect((await cust.ctx.request.get("/api/admin/soc/health")).status()).toBe(403);
  const adm = await roleContext(browser, "ADMIN");
  const res = await adm.ctx.request.get("/api/admin/soc/health");
  expect(res.status()).toBe(200);
  const text = await res.text();
  const body = JSON.parse(text);
  expect(body).toMatchObject({ state: "on", environment: "test", endpointHost: new URL(process.env.SOC_E2E_URL ?? "http://127.0.0.1:18090").host });
  for (const secret of [file("SOC_E2E_KEY_FILE"), file("SOC_E2E_CRON_FILE")]) expect(text).not.toContain(secret);
  console.log(`EVIDENCE health: state=${body.state} outbox=${JSON.stringify(body.outbox?.byStatus ?? body.outbox)}`);
  await anon.close(); await cust.ctx.close(); await adm.ctx.close();
});

test("no secret, credential or personal identifier appears in SOC-Lite's stored events, its logs or APORIA's logs", async () => {
  const key = file("SOC_E2E_KEY_FILE");
  const cron = file("SOC_E2E_CRON_FILE");
  const stored: SocEvent[] = [];
  for (const source_app of ["aporia-web", "aporia-admin"]) stored.push(...(await events({ source_app })));
  expect(stored.length).toBeGreaterThan(20);
  const wire = JSON.stringify(stored);
  const needles = [PASSWORD, "wrong-password", "session_token", "aporia.", "Bearer", key, cron, ...emails, ...emails.map((e) => e.split("@")[0])];
  for (const n of needles) expect(wire, "stored events").not.toContain(n);
  expect(wire).not.toMatch(/@aporia-test\.example/);

  const socLogs = compose("logs", "backend", "--no-color", "--tail", "5000");
  for (const n of [PASSWORD, "wrong-password", key, cron, ...emails]) expect(socLogs, "SOC-Lite logs").not.toContain(n);
  const own = readFileSync(E.SOC_E2E_SERVER_LOG ?? "", "utf8");
  for (const n of [PASSWORD, "wrong-password", key, cron, ...emails]) expect(own, "APORIA server log").not.toContain(n);
  console.log(`EVIDENCE secrets: scanned ${stored.length} stored events, SOC-Lite logs (${socLogs.length} chars) and APORIA log (${own.length} chars): no key, cron secret, password or email`);
});
