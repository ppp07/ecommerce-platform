import { expect, test, type Page } from "@playwright/test";

import { PASSWORD, captureAction, newContext, registerVerified, replay, roleContext, signIn, tamper } from "../helpers/auth";
import { fillProduct } from "../helpers/admin-ui";
import { cleanupTestData, randomIp, testDb, testSku } from "../helpers/db";
import { cartOf, makeProduct, ordersOf, seedAddress, seedCart } from "../helpers/shop";
import { accountReady, hydrated } from "../helpers/ui";
import { accept, startMock } from "../helpers/soc-mock";

/**
 * APORIA instrumentation, observed ON THE WIRE: the app (production build) is started with SOC_LITE_URL pointing at a
 * local receiver, the browser performs real workflows, and the events that arrive are inspected. The same events are
 * validated against a real SOC-Lite in the end-to-end stage (docs/SOC-LITE-LOCAL.md). Run with `pnpm test:soc`.
 */
test.skip(!process.env.PW_SOC, "run with `pnpm test:soc` (the web server must be started with the receiver address)");
test.describe.configure({ mode: "serial" });

type Ev = { action: string; category: string; outcome?: string; severity: string; source_ip: string; source_app: string; fingerprint?: string; description: string; metadata: Record<string, unknown> };
let receiver: Awaited<ReturnType<typeof startMock>>;
const received = (): Ev[] => receiver.seen.flatMap((s) => s.events as unknown as Ev[]);
const from = (ip: string, action?: string) => received().filter((e) => e.source_ip === ip && (!action || e.action === action));
const waitFor = (ip: string, action: string, n = 1) => expect.poll(() => from(ip, action).length, { timeout: 30_000, message: `${action} from ${ip}` }).toBeGreaterThanOrEqual(n);

test.beforeAll(async () => { receiver = await startMock(accept, 18991); });
test.afterAll(async () => { await receiver.close(); await cleanupTestData(); });

const ctxWithIp = async (browser: Parameters<typeof newContext>[0]) => {
  const ip = randomIp();
  return { ip, ctx: await newContext(browser, { "x-forwarded-for": ip }) };
};

test("authentication: registration, verification, failed and successful login share one pseudonymous handle and carry no secrets", async ({ browser }) => {
  test.setTimeout(120_000);
  const { ip, ctx } = await ctxWithIp(browser);
  const page = await ctx.newPage();
  const email = await registerVerified(page);
  await waitFor(ip, "account_registered");
  await waitFor(ip, "email_verified");

  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await signIn(page, email, "definitely-the-wrong-password");
  await waitFor(ip, "login");
  await signIn(page, email, PASSWORD);
  await expect(page).toHaveURL(/\/account/);
  await expect.poll(() => from(ip, "login").length).toBeGreaterThanOrEqual(2);

  const logins = from(ip, "login");
  const failure = logins.find((e) => e.outcome === "failure")!;
  const success = logins.find((e) => e.outcome === "success")!;
  expect(failure.category).toBe("authentication");
  expect(success.category).toBe("authentication");
  expect(failure.metadata.username).toMatch(/^acct-[0-9a-f]{16}$/);
  expect(success.metadata.username, "failures and successes correlate on one handle").toBe(failure.metadata.username);
  expect(failure.metadata.reason).toBe("invalid_credentials");
  expect(failure.metadata.status_code).toBe(401);
  expect(failure.source_app).toBe("aporia-web");
  expect(failure.fingerprint).toMatch(/^aporia-web:test:/);

  const wire = JSON.stringify(received().filter((e) => e.source_ip === ip));
  for (const secret of [email, email.split("@")[0], PASSWORD, "definitely-the-wrong-password", "session_token", "aporia."]) expect(wire, secret).not.toContain(secret);
  expect(receiver.seen.every((s) => s.headers["x-api-key"] === "test-ingest-key-0123456789abcdef")).toBe(true);
  await ctx.close();
});

test("authentication: a burst of wrong passwords is rate limited and reported", async ({ browser }) => {
  test.setTimeout(120_000);
  const { ip, ctx } = await ctxWithIp(browser);
  const page = await ctx.newPage();
  const email = await registerVerified(page);
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  for (let i = 0; i < 7; i++) {
    const res = await ctx.request.post("/api/auth/sign-in/email", { data: { email, password: `wrong-password-${i}` }, headers: { origin: "http://localhost:3100" } });
    expect([401, 429]).toContain(res.status());
  }
  await waitFor(ip, "auth_rate_limited");
  expect(from(ip, "login").filter((e) => e.outcome === "failure").length).toBeGreaterThanOrEqual(3);
  expect(from(ip, "auth_rate_limited")[0].metadata.endpoint).toBe("/sign-in/email");
  await ctx.close();
});

test("authorization: a customer on an admin page and on another customer's order are reported", async ({ browser }) => {
  test.setTimeout(150_000);
  const p = await makeProduct({ stock: 5 });
  const owner = await roleContext(browser, "CUSTOMER");
  await seedAddress(owner.email);
  await seedCart(owner.email, [{ productId: p, quantity: 1 }]);
  await owner.page.goto("/checkout");
  await hydrated(owner.page.getByRole("button", { name: /Place test order/ }));
  await owner.page.getByRole("button", { name: /Place test order/ }).click();
  await expect(owner.page).toHaveURL(/\/checkout\/confirmation\//);
  const [order] = await ordersOf(owner.email);

  const { ip, ctx } = await ctxWithIp(browser);
  const page = await ctx.newPage();
  await registerVerified(page);
  expect((await page.goto("/admin"))?.status()).toBe(404);
  await waitFor(ip, "admin_access_denied");
  expect((await page.goto(`/account/orders/${order.id}`))?.status()).toBe(404);
  await waitFor(ip, "customer_resource_access_denied");
  // A mistyped order id that exists nowhere is NOT an access attempt.
  const before = from(ip, "customer_resource_access_denied").length;
  expect((await page.goto("/account/orders/does-not-exist"))?.status()).toBe(404);
  await page.waitForTimeout(2500);
  expect(from(ip, "customer_resource_access_denied").length).toBe(before);

  const denied = from(ip, "admin_access_denied")[0];
  expect(denied.source_app).toBe("aporia-admin");
  expect(denied.metadata.path).toMatch(/^\/admin/);
  expect(JSON.stringify(received())).not.toContain(order.id);
  await ctx.close(); await owner.ctx.close();
});

test("commerce: repeated checkout failures are flagged; impossible cart quantities are reported; one event per failure", async ({ browser }) => {
  test.setTimeout(180_000);
  const p = await makeProduct({ stock: 5, pricePaise: 120_000 });
  const ip = randomIp();
  const ctx = await newContext(browser, { "x-forwarded-for": ip });
  const page = await ctx.newPage();
  const email = await registerVerified(page);
  await seedAddress(email);
  await seedCart(email, [{ productId: p, quantity: 1 }]);
  await page.goto("/checkout");
  const place = page.getByRole("button", { name: /Place test order/ });
  await hydrated(place);
  const real = await captureAction(page, async () => { await place.click(); }, "idempotencyKey");
  const total = 120_000;
  expect(real.body.toString("latin1")).toContain(String(total));
  const stale = (n: number) => tamper(real, `\r\n\r\n${total}\r\n`, `\r\n\r\n${total - n}\r\n`);
  for (let i = 1; i <= 3; i++) {
    expect((await replay(ctx, stale(i))).text).toContain("Prices or shipping changed");
    await expect.poll(() => from(ip, "checkout_failed").length, { timeout: 30_000 }).toBeGreaterThanOrEqual(i);
  }
  await waitFor(ip, "checkout_flagged");
  expect(from(ip, "checkout_failed")).toHaveLength(3);
  const flagged = from(ip, "checkout_flagged")[0];
  expect(flagged.severity).toBe("medium");
  expect(flagged.metadata.signals).toContain("repeated_failures");
  expect(from(ip, "checkout_failed")[0].metadata.reason).toBe("price_changed");
  expect(await ordersOf(email)).toHaveLength(0);

  // Cart quantities the storefront can never send.
  await page.goto("/shop");
  await hydrated(page.getByRole("button", { name: "Add Open-back studio headphones to cart" }));
  await accountReady(page);
  const add = await captureAction(page, async () => { await page.getByRole("button", { name: "Add Open-back studio headphones to cart" }).click(); }, `"prod_001",1]`);
  for (const qty of ["-5", "9999", "1.5"]) await replay(ctx, tamper(add, `"prod_001",1]`, `"prod_001",${qty}]`));
  await waitFor(ip, "inventory_manipulation_attempt", 3);
  expect(from(ip, "inventory_manipulation_attempt").map((e) => e.metadata.requested_quantity).sort()).toEqual([-5, 1.5, 9999].sort());
  expect(Object.keys(await cartOf(email)), "the cart is untouched").toEqual([p]);
  await ctx.close();
});

test("commerce: a large first order from a brand-new account is flagged, an ordinary one is not", async ({ browser }) => {
  test.setTimeout(150_000);
  const big = await makeProduct({ stock: 5, pricePaise: 6_000_000 });
  const small = await makeProduct({ stock: 5, pricePaise: 50_000 });
  const place = (page: Page) => page.getByRole("button", { name: /Place test order/ });
  for (const [product, expectFlag] of [[big, true], [small, false]] as const) {
    const { ip, ctx } = await ctxWithIp(browser);
    const page = await ctx.newPage();
    const email = await registerVerified(page);
    await seedAddress(email);
    await seedCart(email, [{ productId: product, quantity: 1 }]);
    await page.goto("/checkout");
    await hydrated(place(page));
    await place(page).click();
    await expect(page).toHaveURL(/\/checkout\/confirmation\//);
    if (expectFlag) {
      await waitFor(ip, "checkout_flagged");
      expect(from(ip, "checkout_flagged")[0].metadata).toMatchObject({ currency: "INR", order_total_minor: expect.any(Number) });
    } else {
      await page.waitForTimeout(3000);
      expect(from(ip, "checkout_flagged")).toHaveLength(0);
    }
    await ctx.close();
  }
});

test("administration: privileged actions are reported after they commit; refused and replayed ones are reported as denials", async ({ browser }) => {
  test.setTimeout(150_000);
  const ip = randomIp();
  const admin = await newContext(browser, { "x-forwarded-for": ip });
  const page = await admin.newPage();
  const email = await registerVerified(page);
  await testDb().user.update({ where: { email }, data: { role: "ADMIN" } });
  const sku = testSku();
  await page.goto("/admin/products/new");
  await fillProduct(page, { name: `Soc ${sku}`, slug: `tst-${sku.toLowerCase()}`, sku, price: "100", stock: "5" });
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/edit/);
  await waitFor(ip, "admin_action");
  expect(from(ip, "admin_action")[0].metadata).toMatchObject({ audit_action: "product.create", entity: "product", actor_role: "ADMIN" });
  expect(from(ip, "admin_action")[0].severity).toBe("info");

  // Removing stock is a destructive change: medium.
  await page.getByLabel("Add or remove units").fill("-2");
  await page.getByRole("button", { name: "Apply change" }).click();
  await expect(page.getByText("Stock is now 3.")).toBeVisible();
  await expect.poll(() => from(ip, "admin_action").length, { timeout: 30_000 }).toBe(2);
  const adjust = from(ip, "admin_action").find((e) => e.metadata.audit_action === "inventory.adjust")!;
  expect(adjust.severity).toBe("medium");

  // A change the server refuses (more than is in stock) did not happen, so it must not be reported as an admin action.
  await page.getByLabel("Add or remove units").fill("-99");
  await page.getByRole("button", { name: "Apply change" }).click();
  await expect(page.getByText("Not enough stock to remove")).toBeVisible();
  await page.waitForTimeout(2500);
  expect(from(ip, "admin_action")).toHaveLength(2);

  // The same request, replayed by a customer and by an anonymous caller, is refused and reported.
  await page.getByLabel("Add or remove units").fill("1");
  const captured = await captureAction(page, async () => { await page.getByRole("button", { name: "Apply change" }).click(); }, "delta");
  const cust = await ctxWithIp(browser);
  const cpage = await cust.ctx.newPage();
  await registerVerified(cpage);
  const r1 = await replay(cust.ctx, captured);
  expect(r1.text).not.toContain("Stock is now");
  await waitFor(cust.ip, "admin_action_denied");
  expect(from(cust.ip, "admin_action_denied")[0].metadata).toMatchObject({ reason: "forbidden", permission: "inventory:adjust", role: "CUSTOMER" });
  // Without any cookie the proxy gate turns the request away before an action runs (ordinary scanning: not reported).
  const nobody = await ctxWithIp(browser);
  await replay(nobody.ctx, captured);
  // A cookie the server cannot match to a session (expired or forged) gets past the optimistic gate and is refused by the action.
  const anon = await ctxWithIp(browser);
  await anon.ctx.addCookies([{ name: "aporia.session_token", value: "forged-value-that-matches-no-session", url: "http://localhost:3100" }]);
  await replay(anon.ctx, captured);
  await waitFor(anon.ip, "admin_action_denied");
  expect(from(nobody.ip, "admin_action_denied")).toHaveLength(0);
  expect(from(anon.ip, "admin_action_denied")[0].metadata.reason).toBe("unauthenticated");
  expect(await testDb().inventoryItem.findFirstOrThrow({ where: { product: { sku } } }).then((i) => i.quantity)).toBe(3);
  await admin.close(); await cust.ctx.close(); await anon.ctx.close(); await nobody.ctx.close();
});
