import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { PASSWORD, captureAction, newContext, registerVerified, replay, roleContext, signIn, tamper } from "../helpers/auth";
import { cleanupTestData, randomIp, testDb } from "../helpers/db";
import { cartOf, makeProduct, ordersOf, seedAddress, seedCart } from "../helpers/shop";
import { Soc, compose, ipContext, readSecret, type SocAlert } from "../helpers/soc-real";
import { accountReady, hydrated } from "../helpers/ui";

/**
 * Day 24: real storefront behaviour -> real SOC-Lite detections. Each scenario drives the production build with a
 * browser, waits for the events to reach a real, isolated SOC-Lite, runs its real detection engine and reads the alerts.
 * Needs the throwaway stack (see docs/DAY-24-DETECTION-VALIDATION.md). Secrets come from files and are never printed.
 */
const E = process.env;
test.skip(!E.PW_SOC_E2E, "run with PW_SOC_E2E=1 against the throwaway SOC-Lite stack");
test.describe.configure({ mode: "serial" });

const soc = new Soc();
const emails: string[] = [];
test.beforeAll(() => soc.login());
test.afterAll(() => cleanupTestData());

const rule = (alerts: SocAlert[], key: string) => alerts.filter((a) => a.rule_key === key);
const placeBtn = (page: Page) => page.getByRole("button", { name: /Place test order/ });

/** A verified customer with an address and the given cart; returns what is needed to fail checkouts at will. */
async function shopper(browser: Parameters<typeof ipContext>[0], price = 120_000, ip?: string) {
  const c = ip ? { ip, ctx: await newContext(browser, { "x-forwarded-for": ip }) } : await ipContext(browser);
  const page = await c.ctx.newPage();
  const email = await registerVerified(page);
  emails.push(email);
  const product = await makeProduct({ stock: 20, pricePaise: price });
  await seedAddress(email);
  await seedCart(email, [{ productId: product, quantity: 1 }]);
  return { ...c, page, email, product, price };
}

/** Builds the real "place order" request, then lets the test replay it with a wrong total (a refused checkout). */
async function failingCheckout(s: Awaited<ReturnType<typeof shopper>>) {
  await s.page.goto("/checkout");
  await hydrated(placeBtn(s.page));
  const real = await captureAction(s.page, async () => { await placeBtn(s.page).click(); }, "idempotencyKey");
  return async (i: number) => {
    const r = await replay(s.ctx, tamper(real, `\r\n\r\n${s.price}\r\n`, `\r\n\r\n${s.price - i}\r\n`));
    expect(r.text).toContain("Prices or shipping changed");
  };
}

test("ordinary behaviour raises no e-commerce alert", async ({ browser }) => {
  test.setTimeout(240_000);
  const s = await shopper(browser);
  await s.page.goto("/account");
  await s.page.getByRole("button", { name: "Sign out" }).click();
  await expect(s.page).toHaveURL(/\/$/);
  await signIn(s.page, s.email, "one-typo-in-the-password");
  await expect(s.page.locator("p[role=alert]")).toBeVisible();
  await signIn(s.page, s.email, PASSWORD);
  await expect(s.page).toHaveURL(/\/account/);
  const fail = await failingCheckout(s); // one price change, then the shopper recovers
  await fail(1);
  await s.page.goto("/checkout");
  await hydrated(placeBtn(s.page));
  await placeBtn(s.page).click();
  await expect(s.page).toHaveURL(/\/checkout\/confirmation\//);
  await soc.waitForEvents({ source_ip: s.ip, action: "checkout_failed" }, 1);
  await soc.waitForEvents({ source_ip: s.ip, action: "login", outcome: "success" }, 1);
  const handle = await soc.handleOf(s.ip, "checkout_failed");
  await soc.detect();
  const mine = await soc.alertsFor({ ip: s.ip, handle });
  expect(mine.map((a) => a.rule_key)).toEqual([]);
  console.log("EVIDENCE legitimate: register, verify, 1 typo, login, 1 checkout failure then success -> 0 alerts");
  await s.ctx.close();
});

test("repeated checkout failures raise one alert that grows; the storefront's own repeated-failure flag does not double it", async ({ browser }) => {
  test.setTimeout(240_000);
  const s = await shopper(browser);
  const fail = await failingCheckout(s);
  for (let i = 1; i <= 3; i++) await fail(i);
  await soc.waitForEvents({ source_ip: s.ip, action: "checkout_failed" }, 3);
  await soc.waitForEvents({ source_ip: s.ip, action: "checkout_flagged" }, 1); // APORIA flagged the 3rd failure
  const handle = await soc.handleOf(s.ip, "checkout_failed");
  await soc.detect();
  let mine = await soc.alertsFor({ handle });
  const burst = rule(mine, "ecommerce.checkout_failure_burst");
  expect(burst).toHaveLength(1);
  expect(burst[0]).toMatchObject({ severity: "low", count: 3 });
  expect(burst[0].evidence_event_ids).toHaveLength(3);
  expect(rule(mine, "ecommerce.checkout_flagged"), "one episode, one alert").toHaveLength(0);
  expect(burst[0].description).not.toMatch(/@|password|cookie/i);
  for (let i = 4; i <= 6; i++) await fail(i);
  await soc.waitForEvents({ source_ip: s.ip, action: "checkout_failed" }, 6);
  await soc.detect();
  await soc.detect();
  mine = await soc.alertsFor({ handle });
  const grown = rule(mine, "ecommerce.checkout_failure_burst");
  expect(grown).toHaveLength(1);
  expect(grown[0].id).toBe(burst[0].id);
  expect(grown[0]).toMatchObject({ severity: "medium", count: 6 });
  console.log(`EVIDENCE checkout: 3 failures -> low (count 3); 6 failures -> same alert, medium (count 6); flag events not double-reported`);
  expect(await ordersOf(s.email)).toHaveLength(0);
  await s.ctx.close();
});

test("two accounts behind one address never combine", async ({ browser }) => {
  test.setTimeout(240_000);
  const ip = randomIp();
  const a = await shopper(browser, 120_000, ip);
  const b = await shopper(browser, 120_000, ip);
  const [failA, failB] = [await failingCheckout(a), await failingCheckout(b)];
  for (let i = 1; i <= 2; i++) { await failA(i); await failB(i); }
  await soc.waitForEvents({ source_ip: ip, action: "checkout_failed" }, 4);
  await soc.detect();
  const mine = await soc.alertsFor({ ip });
  expect(rule(mine, "ecommerce.checkout_failure_burst")).toHaveLength(0); // four failures from one address, but two per account
  console.log("EVIDENCE isolation: 2 accounts x 2 failures from one address -> no alert");
  await a.ctx.close(); await b.ctx.close();
});

test("a large first order from a brand-new account is flagged for review", async ({ browser }) => {
  test.setTimeout(240_000);
  const s = await shopper(browser, 6_000_000);
  await s.page.goto("/checkout");
  await hydrated(placeBtn(s.page));
  await placeBtn(s.page).click();
  await expect(s.page).toHaveURL(/\/checkout\/confirmation\//);
  await soc.waitForEvents({ source_ip: s.ip, action: "checkout_flagged" }, 1);
  const handle = await soc.handleOf(s.ip, "checkout_flagged");
  await soc.detect();
  const [alert] = rule(await soc.alertsFor({ handle }), "ecommerce.checkout_flagged");
  expect(alert).toMatchObject({ severity: "medium", count: 1 });
  console.log(`EVIDENCE flagged order: ${alert.title}`);
  await s.ctx.close();
});

test("impossible cart quantities raise an inventory-manipulation alert", async ({ browser }) => {
  test.setTimeout(240_000);
  const { ip, ctx } = await ipContext(browser);
  const page = await ctx.newPage();
  const email = await registerVerified(page);
  emails.push(email);
  await page.goto("/shop");
  await hydrated(page.getByRole("button", { name: "Add Open-back studio headphones to cart" }));
  await accountReady(page);
  const add = await captureAction(page, async () => { await page.getByRole("button", { name: "Add Open-back studio headphones to cart" }).click(); }, `"prod_001",1]`);
  await replay(ctx, tamper(add, `"prod_001",1]`, `"prod_001",-5]`));
  await soc.waitForEvents({ source_ip: ip, action: "inventory_manipulation_attempt" }, 1);
  await soc.detect();
  expect(rule(await soc.alertsFor({ ip }), "ecommerce.inventory_manipulation"), "one is below the threshold").toHaveLength(0);
  for (const q of ["9999", "1.5"]) await replay(ctx, tamper(add, `"prod_001",1]`, `"prod_001",${q}]`));
  await soc.waitForEvents({ source_ip: ip, action: "inventory_manipulation_attempt" }, 3);
  await soc.detect();
  const [alert] = rule(await soc.alertsFor({ ip }), "ecommerce.inventory_manipulation");
  expect(alert).toMatchObject({ severity: "low", count: 3 });
  expect(Object.keys(await cartOf(email))).toEqual([]);
  console.log("EVIDENCE inventory: 1 attempt -> quiet; 3 attempts -> low alert; cart untouched");
  await ctx.close();
});

test("admin probing and other customers' records raise alerts and open one incident for the account", async ({ browser }) => {
  test.setTimeout(300_000);
  const owner = await roleContext(browser, "CUSTOMER");
  const product = await makeProduct({ stock: 5 });
  await seedAddress(owner.email);
  await seedCart(owner.email, [{ productId: product, quantity: 1 }]);
  await owner.page.goto("/checkout");
  await hydrated(placeBtn(owner.page));
  await placeBtn(owner.page).click();
  await expect(owner.page).toHaveURL(/\/checkout\/confirmation\//);
  const [order] = await ordersOf(owner.email);
  const address = await testDb().address.findFirstOrThrow({ where: { user: { email: owner.email } } });

  const { ip, ctx } = await ipContext(browser);
  const page = await ctx.newPage();
  emails.push(await registerVerified(page));
  for (let i = 0; i < 2; i++) expect((await page.goto("/admin"))?.status()).toBe(404);
  await soc.waitForEvents({ source_ip: ip, action: "admin_access_denied" }, 2);
  await soc.detect();
  const handle = await soc.handleOf(ip, "admin_access_denied");
  expect(rule(await soc.alertsFor({ handle }), "ecommerce.admin_access_abuse"), "a second refusal is still below the threshold").toHaveLength(0);
  expect((await page.goto("/admin"))?.status()).toBe(404);
  for (let i = 0; i < 3; i++) expect((await page.goto(`/account/orders/${order.id}`))?.status()).toBe(404);
  await soc.waitForEvents({ source_ip: ip, action: "admin_access_denied" }, 3);
  await soc.waitForEvents({ source_ip: ip, action: "customer_resource_access_denied" }, 3);
  await soc.detect();
  const mine = await soc.alertsFor({ handle });
  const adminAlert = rule(mine, "ecommerce.admin_access_abuse");
  const probeAlert = rule(mine, "ecommerce.resource_access_probing");
  expect(adminAlert).toHaveLength(1);
  expect(adminAlert[0]).toMatchObject({ severity: "medium", count: 3 });
  expect(probeAlert).toHaveLength(1);
  expect(probeAlert[0]).toMatchObject({ severity: "medium", count: 3 });
  expect(JSON.stringify(mine)).not.toContain(order.id); // evidence names the event, never the foreign record
  expect(JSON.stringify(mine)).not.toContain(address.id);

  const corr = await soc.admin("POST", "/incidents/correlate");
  expect(corr.status).toBe(200);
  const incidents = (await soc.admin("GET", "/incidents?limit=100")).json.items as { id: string; alert_count: number; entities: { users: string[] } }[];
  const mineInc = incidents.filter((i) => i.entities.users.includes(handle));
  expect(mineInc).toHaveLength(1);
  expect(mineInc[0].alert_count).toBeGreaterThanOrEqual(2);
  console.log(`EVIDENCE authz: 2 refusals quiet; 3 -> admin_access_abuse medium + resource_access_probing medium; correlated into 1 incident (${mineInc[0].alert_count} alerts)`);
  await ctx.close(); await owner.ctx.close();
});

test("repeated refused order-status changes raise a low alert", async ({ browser }) => {
  test.setTimeout(240_000);
  const s = await shopper(browser, 50_000);
  await s.page.goto("/checkout");
  await hydrated(placeBtn(s.page));
  await placeBtn(s.page).click();
  await expect(s.page).toHaveURL(/\/checkout\/confirmation\//);
  const [order] = await ordersOf(s.email);
  await s.page.goto(`/account/orders/${order.id}`);
  await hydrated(s.page.getByRole("button", { name: "Cancel this order" }));
  await s.page.getByRole("button", { name: "Cancel this order" }).click();
  const cancel = await captureAction(s.page, async () => { await s.page.getByRole("button", { name: "Cancel order", exact: true }).click(); }, order.id);
  await replay(s.ctx, cancel); // the genuine cancellation
  for (let i = 0; i < 3; i++) await replay(s.ctx, cancel); // already cancelled: refused
  await soc.waitForEvents({ source_ip: s.ip, action: "order_transition_rejected" }, 3);
  await soc.detect();
  const handle = await soc.handleOf(s.ip, "order_transition_rejected");
  const [alert] = rule(await soc.alertsFor({ handle }), "ecommerce.order_transition_abuse");
  expect(alert).toMatchObject({ severity: "low", count: 3 });
  console.log("EVIDENCE order state: 3 refused transitions -> low alert");
  await s.ctx.close();
});

test("rate limiting from one address is detected beside the failed-login rules", async ({ browser }) => {
  test.setTimeout(240_000);
  const { ip, ctx } = await ipContext(browser);
  const page = await ctx.newPage();
  const email = await registerVerified(page);
  emails.push(email);
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  const statuses: number[] = [];
  for (let i = 0; i < 12; i++) statuses.push((await ctx.request.post("/api/auth/sign-in/email", { data: { email, password: `wrong-${i}-password` }, headers: { origin: "http://localhost:3100" } })).status());
  expect(statuses.filter((s) => s === 401)).toHaveLength(5);
  expect(statuses.filter((s) => s === 429).length).toBeGreaterThanOrEqual(5);
  await soc.waitForEvents({ source_ip: ip, action: "auth_rate_limited" }, 5);
  await soc.waitForEvents({ source_ip: ip, action: "login", outcome: "failure" }, 5);
  await soc.detect();
  const mine = await soc.alertsFor({ ip });
  expect(rule(mine, "ecommerce.auth_rate_limit_abuse")).toHaveLength(1);
  expect(rule(mine, "ecommerce.auth_rate_limit_abuse")[0].severity).toBe("low");
  expect(rule(mine, "auth.repeated_failed_login")).toHaveLength(1); // the existing rule still sees the failures
  console.log(`EVIDENCE rate limit: ${statuses.filter((s) => s === 429).length} refusals -> ecommerce.auth_rate_limit_abuse low; auth.repeated_failed_login still fires`);
  await ctx.close();
});

test("events delivered late, after SOC-Lite was down, are still detected exactly once", async ({ browser }) => {
  test.setTimeout(480_000);
  const s = await shopper(browser);
  const fail = await failingCheckout(s);
  const db = testDb();
  compose("stop", "backend");
  try {
    for (let i = 1; i <= 3; i++) await fail(i);
    for (let i = 0; i < 3; i++) expect((await s.page.goto("/admin"))?.status()).toBe(404);
    await expect.poll(() => db.securityEventOutbox.count({ where: { sourceIp: s.ip, status: "PENDING", action: { in: ["checkout_failed", "admin_access_denied"] } } }), { timeout: 60_000 }).toBeGreaterThanOrEqual(6);
  } finally {
    compose("start", "backend");
  }
  await expect.poll(async () => (await fetch(`${process.env.SOC_E2E_URL ?? "http://127.0.0.1:18090"}/health`).catch(() => ({ status: 0 }))).status, { timeout: 90_000 }).toBe(200);
  const cron = readSecret("SOC_E2E_CRON_FILE");
  await expect.poll(async () => {
    await db.securityEventOutbox.updateMany({ where: { sourceIp: s.ip, status: "PENDING" }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
    expect((await fetch("http://localhost:3100/api/internal/soc/drain", { method: "POST", headers: { authorization: `Bearer ${cron}` } })).status).toBe(200);
    return db.securityEventOutbox.count({ where: { sourceIp: s.ip, status: { in: ["PENDING", "DEAD"] } } });
  }, { timeout: 120_000, intervals: [3_000] }).toBe(0);
  const handle = await soc.handleOf(s.ip, "checkout_failed");
  expect(await soc.events({ source_ip: s.ip, action: "checkout_failed" })).toHaveLength(3); // no duplicates after the retries
  await soc.detect();
  await soc.detect();
  const mine = await soc.alertsFor({ handle });
  expect(rule(mine, "ecommerce.checkout_failure_burst")).toHaveLength(1);
  expect(rule(mine, "ecommerce.checkout_failure_burst")[0]).toMatchObject({ severity: "low", count: 3 });
  expect(rule(mine, "ecommerce.admin_access_abuse")).toHaveLength(1);
  console.log("EVIDENCE late delivery: 6 events queued during the outage, delivered after restart, detected once each (checkout low x1, admin medium x1)");
  await s.ctx.close();
});

test("no secret or personal identifier appears in stored events, alerts, incidents or logs", async () => {
  const key = readSecret("SOC_E2E_KEY_FILE");
  const cron = readSecret("SOC_E2E_CRON_FILE");
  const stored = [...(await soc.events({ source_app: "aporia-web" })), ...(await soc.events({ source_app: "aporia-admin" }))];
  const alerts = await soc.alerts();
  const details = await Promise.all(alerts.map(async (a) => (await soc.admin("GET", `/alerts/${a.id}`)).json));
  const incidents = (await soc.admin("GET", "/incidents?limit=100")).json;
  expect(stored.length).toBeGreaterThan(30);
  expect(alerts.filter((a) => a.rule_key.startsWith("ecommerce.")).length).toBeGreaterThanOrEqual(7);
  const blob = JSON.stringify({ stored, alerts, details, incidents });
  const needles = [PASSWORD, "wrong-", "one-typo", "session_token", "aporia.session", "Bearer", key, cron, ...emails, ...emails.map((e) => e.split("@")[0])];
  for (const n of needles) expect(blob, "SOC-Lite data").not.toContain(n);
  expect(blob).not.toMatch(/@aporia-test\.example/);
  const socLogs = compose("logs", "backend", "--no-color", "--tail", "8000");
  const own = readFileSync(E.SOC_E2E_SERVER_LOG ?? "", "utf8");
  for (const n of [PASSWORD, "wrong-", key, cron, ...emails]) {
    expect(socLogs, "SOC-Lite log").not.toContain(n);
    expect(own, "APORIA log").not.toContain(n);
  }
  console.log(`EVIDENCE privacy: scanned ${stored.length} events, ${alerts.length} alerts (+details), incidents, SOC-Lite log and APORIA log: no key, cron secret, password, cookie or email`);
});
