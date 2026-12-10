import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { PASSWORD, captureAction, newContext, registerVerified, replay, roleContext, tamper } from "../helpers/auth";
import { randomIp, testDb } from "../helpers/db";
import { cartOf, makeProduct, ordersOf, seedAddress, seedCart, stockOf } from "../helpers/shop";
import { ipContext, readSecret } from "../helpers/soc-real";
import { accountReady, hydrated } from "../helpers/ui";
import type { Ctx } from "./sim";
import { syntheticEvent, syntheticHandle } from "./synthetic";
import type { NotTested, ScenarioDef } from "./types";

/**
 * Day 25 scenario catalogue. Every attacker is a synthetic account on a synthetic address; every victim is a synthetic
 * account created by the same run. Request counts are capped by LIMITS (sim.ts). Nothing leaves localhost.
 */
const ORIGIN = process.env.PW_ORIGIN ?? "http://localhost:3100";
type Env = { browser: Browser };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const placeBtn = (page: Page) => page.getByRole("button", { name: /Place test order/ });
const signInApi = (ctx: BrowserContext, email: string, password: string) => ctx.request.post("/api/auth/sign-in/email", { data: { email, password }, headers: { origin: ORIGIN } });
const signOut = async (page: Page) => { await page.goto("/account"); await page.getByRole("button", { name: "Sign out" }).click(); await expect(page).toHaveURL(/\/$/); };
const ADD = "Add Open-back studio headphones to cart";

async function shopper(c: Ctx, browser: Browser, price = 120_000, ip?: string) {
  const base = ip ? { ip, ctx: await newContext(browser, { "x-forwarded-for": ip }) } : await ipContext(browser);
  c.ips.add(base.ip);
  const page = await base.ctx.newPage();
  const email = await registerVerified(page);
  const product = await makeProduct({ stock: 20, pricePaise: price });
  await seedAddress(email);
  await seedCart(email, [{ productId: product, quantity: 1 }]);
  return { ...base, page, email, product, price };
}
type Shopper = Awaited<ReturnType<typeof shopper>>;

/** Captures the real "place order" request once; `fail` replays it with a wrong total, which the server refuses. */
async function refusals(s: Shopper) {
  await s.page.goto("/checkout");
  await hydrated(placeBtn(s.page));
  const real = await captureAction(s.page, async () => { await placeBtn(s.page).click(); }, "idempotencyKey");
  return async (c: Ctx, i: number, ctx: BrowserContext = s.ctx) => {
    await c.pace();
    const r = await replay(ctx, tamper(real, `\r\n\r\n${s.price}\r\n`, `\r\n\r\n${s.price - i}\r\n`));
    c.check(`wrong-total checkout #${i} refused by the server`, r.text.includes("Prices or shipping changed"));
  };
}
async function placeOrder(page: Page) {
  await page.goto("/checkout");
  await hydrated(placeBtn(page));
  await placeBtn(page).click();
  await expect(page).toHaveURL(/\/checkout\/confirmation\//);
}
async function ownerWithOrder(browser: Browser) {
  const owner = await roleContext(browser, "CUSTOMER");
  const product = await makeProduct({ stock: 5 });
  await seedAddress(owner.email);
  await seedCart(owner.email, [{ productId: product, quantity: 1 }]);
  await placeOrder(owner.page);
  const [order] = await ordersOf(owner.email);
  return { owner, order };
}

export const DEFS: ScenarioDef[] = [
  { id: "A1", title: "Authentication abuse: repeated wrong passwords until rate limited", category: "Authentication", kind: "attack", detectionExpected: true, expectedStatus: "DETECTED",
    summary: "12 wrong-password sign-ins against one synthetic account from one address.", method: "Real sign-in endpoint, real rate limiter.",
    controls: ["Sign-in rejects every wrong password (401)", "APORIA's own limiter answers 429 after 5 attempts a minute", "No attempt authenticates"] },
  { id: "A2", title: "Authentication abuse: guessing, then a correct sign-in", category: "Authentication", kind: "attack", detectionExpected: true, expectedStatus: "DETECTED", timeoutMs: 330_000,
    summary: "10 wrong passwords in two limiter windows, then the correct password (the shape of a successful credential-guessing attack).", method: "Real sign-in endpoint; one 62 s pause per window to stay under APORIA's own limiter.",
    controls: ["Every wrong password rejected", "Limiter never reached (only 5 per window)"] },
  { id: "B1", title: "Unauthorized administrator access: customer probes /admin", category: "Authorization", kind: "attack", detectionExpected: true, expectedStatus: "DETECTED",
    summary: "A signed-in ordinary customer requests the admin console 10 times.", method: "Real navigation as a customer.",
    controls: ["Every request answered 404, no admin content", "Account role unchanged"] },
  { id: "B2", title: "Unauthorized administrator access: forged admin stock change", category: "Authorization", kind: "attack", detectionExpected: true, expectedStatus: "DETECTED",
    summary: "A customer replays an administrator's stock-adjustment request 3 times.", method: "A real admin request is captured, then replayed with the customer's session.",
    controls: ["Server refuses with a permission check", "Stock unchanged"] },
  { id: "C1", title: "Resource-access probing: another customer's order", category: "Authorization", kind: "attack", detectionExpected: true, expectedStatus: "DETECTED",
    summary: "A customer requests another customer's order page 3 times.", method: "Real navigation to an existing order id.",
    controls: ["404 for every attempt", "Victim's order untouched", "Alert evidence never names the order"] },
  { id: "D1", title: "Checkout abuse: repeated refused checkouts, then a normal recovery", category: "Checkout", kind: "attack", detectionExpected: true, expectedStatus: "DETECTED",
    summary: "3 checkouts with a manipulated total, then a genuine checkout.", method: "Real server action replayed with a wrong total.",
    controls: ["Server refuses every manipulated total", "No order created by a refused attempt", "Genuine checkout then succeeds"] },
  { id: "D2", title: "Checkout abuse: large first order from a brand-new account", category: "Checkout", kind: "attack", detectionExpected: true, expectedStatus: "DETECTED",
    summary: "An order of ₹60,000 within minutes of registering.", method: "Real checkout with a priced test product.",
    controls: ["APORIA flags but does not block (test checkout)"] },
  { id: "E1", title: "Inventory manipulation: impossible cart quantities", category: "Inventory", kind: "attack", detectionExpected: true, expectedStatus: "DETECTED",
    summary: "5 add-to-cart requests with quantities the interface cannot send (-5, 9999, 1.5, -1, 100000).", method: "Real add-to-cart request, tampered.",
    controls: ["Server rejects every quantity", "Cart and stock unchanged"] },
  { id: "F1", title: "Order-state manipulation: replaying a cancellation", category: "Orders", kind: "attack", detectionExpected: true, expectedStatus: "DETECTED",
    summary: "A valid cancellation, then the same request replayed 3 times.", method: "Real cancel request captured and replayed.",
    controls: ["Order stays cancelled", "Stock restored exactly once", "No extra history rows"] },
  { id: "G1", title: "Mixed attack: one attacker, three categories, a bystander, duplicate delivery", category: "Correlation", kind: "attack", detectionExpected: true, expectedStatus: "DETECTED", timeoutMs: 300_000,
    summary: "One account probes /admin, another customer's order and checkout totals while a different account on the same address shops normally; every event is then delivered a second time.", method: "Real behaviour; duplicate delivery by re-queueing already-sent outbox rows.",
    controls: ["Every attempt refused", "Bystander unaffected"] },
  { id: "V1", title: "Evasion: one account used from several addresses", category: "Evasion", kind: "evasion", detectionExpected: true, expectedStatus: "DETECTED", timeoutMs: 300_000,
    summary: "One account signs in from 3 addresses and each address makes 2 refused checkouts.", method: "Real sessions with different forwarded addresses.",
    controls: ["Every manipulated total refused"] },
  { id: "V2", title: "Evasion: several accounts used from one address", category: "Evasion", kind: "evasion", detectionExpected: true, expectedStatus: "DETECTED", timeoutMs: 300_000,
    summary: "3 accounts on one address make 5 wrong sign-ins between them and 2 refused checkouts each.", method: "Real sign-in and checkout.",
    controls: ["Every attempt refused"],
    limitation: "Only the per-address failed-login rule sees this. The e-commerce rules deliberately never combine accounts, so no checkout alert is raised." },
  { id: "V3", title: "Evasion: anonymous scanning of the admin console", category: "Evasion", kind: "evasion", detectionExpected: false, expectedStatus: "BLOCKED BY APPLICATION",
    summary: "6 requests for /admin with no session.", method: "Real navigation without cookies.",
    controls: ["Proxy gate turns every request away before any handler runs"],
    limitation: "By design APORIA does not report anonymous scanning (constant internet noise), so SOC-Lite never sees it." },
  { id: "L1", title: "Limitation: failed sign-ins spread over several addresses", category: "Evasion", kind: "limitation", detectionExpected: true, expectedStatus: "NOT DETECTED",
    summary: "6 wrong passwords for one account, 2 from each of 3 addresses.", method: "Real sign-in endpoint.",
    controls: ["Every wrong password rejected"],
    limitation: "SOC-Lite's default failed-login rules count per source address (threshold 5 in 5 minutes). Two per address stays under it. The account-level long-horizon rules are off by default and need at least 20 failures." },
  { id: "S1", title: "Delayed, out-of-order and duplicate delivery (labelled synthetic events)", category: "Delivery", kind: "synthetic", detectionExpected: true, expectedStatus: "DETECTED",
    summary: "3 checkout failures timestamped 23 to 26 minutes ago, delivered newest-first in two batches, then delivered again.", method: "SYNTHETIC events through SOC-Lite's real ingestion with the stack's key.",
    controls: ["Duplicate fingerprints are stored once"] },
  { id: "N1", title: "Benign: registration, one typo, sign-in, ordinary account pages", category: "Benign", kind: "negative", detectionExpected: false, expectedStatus: "CLEAN",
    summary: "A normal customer registers, verifies, mistypes the password once, signs in and opens their account pages.", method: "Real UI.", controls: [] },
  { id: "N2", title: "Benign: shopping, one price change, checkout, valid cancellation", category: "Benign", kind: "negative", detectionExpected: false, expectedStatus: "CLEAN",
    summary: "A normal customer adds an item, hits one stale price, then checks out and cancels the order once.", method: "Real UI and one real refused request.", controls: [] },
  { id: "N3", title: "Benign: administrator makes a valid stock change", category: "Benign", kind: "negative", detectionExpected: false, expectedStatus: "CLEAN",
    summary: "An administrator adds one unit of stock.", method: "Real admin console.", controls: [] },
];

export const NOT_TESTED: NotTested[] = [
  { id: "T1", status: "NOT TESTED", title: "Abusive or compromised administrator (many legitimate-looking admin changes)", reason: "`admin_action` events are stored only: SOC-Lite rules cannot read `audit_action`, so no rule exists and there is nothing to validate." },
  { id: "T2", status: "NOT TESTED", title: "Payment fraud and coupon abuse", reason: "APORIA has a test checkout only: no payments and no coupons exist, so there is no legitimate path to exercise." },
  { id: "T3", status: "NOT TESTED", title: "Session hijacking and impossible travel", reason: "APORIA sends no session-anomaly events; the geo rules are off by default and need a GeoIP database." },
  { id: "T4", status: "NOT TESTED", title: "Coordinated attack across many accounts and many addresses", reason: "SOC-Lite has no reliable cross-account correlation for e-commerce events; the distributed rules are off by default. Not claimed." },
  { id: "T5", status: "NOT TESTED", title: "Denial of service, credential theft, real account takeover", reason: "Out of scope by the rules of this exercise." },
];

type Body = (c: Ctx, e: Env) => Promise<void>;
const adoptFrom = async (c: Ctx, ip: string, action: string) => { c.adopt(await c.soc.handleOf(ip, action)); };

export const BODIES: Record<string, Body> = {
  A1: async (c, { browser }) => {
    const { ip, ctx } = await ipContext(browser);
    c.ips.add(ip);
    const page = await ctx.newPage();
    const email = await registerVerified(page);
    await signOut(page);
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) { await c.pace(); statuses.push((await signInApi(ctx, email, `wrong-${i}-guess`)).status()); }
    c.attackDone();
    c.check("first 5 wrong passwords rejected (401)", statuses.slice(0, 5).every((s) => s === 401), statuses.join(","));
    c.check("attempts 6-12 stopped by the rate limiter (429)", statuses.slice(5).every((s) => s === 429), statuses.join(","));
    c.check("no attempt authenticated", !statuses.includes(200));
    await c.deliver({ ip, action: "login", outcome: "failure", n: 5 });
    await c.deliver({ ip, action: "auth_rate_limited", n: 7 });
    const failures = await c.soc.events({ source_ip: ip, action: "login", outcome: "failure" });
    const handles = new Set(failures.map((e) => String(e.metadata.username)));
    c.check("all 5 failures carry ONE account handle (account-level correlation)", handles.size === 1 && failures.length === 5, `${handles.size} handle(s), ${failures.length} events`);
    c.adopt([...handles][0]);
    await c.detect();
    await c.expectAlert({ rule: "auth.repeated_failed_login", severity: "low", count: 5 });
    await c.expectAlert({ rule: "ecommerce.auth_rate_limit_abuse", severity: "low", count: 7 });
    await c.expectQuiet("auth.brute_force", "5 failures is far below the 20 threshold");
  },

  A2: async (c, { browser }) => {
    const { ip, ctx } = await ipContext(browser);
    c.ips.add(ip);
    const page = await ctx.newPage();
    const email = await registerVerified(page);
    await signOut(page);
    const statuses: number[] = [];
    for (let batch = 0; batch < 2; batch++) {
      for (let i = 0; i < 5; i++) { await c.pace(); statuses.push((await signInApi(ctx, email, `guess-${batch}-${i}`)).status()); }
      c.note("paused 62 s so APORIA's own limiter (5 per minute) is not reached");
      await sleep(62_000);
    }
    await c.pace();
    const final = await signInApi(ctx, email, PASSWORD);
    c.attackDone();
    c.check("all 10 wrong passwords rejected (401), never rate limited", statuses.every((s) => s === 401), statuses.join(","));
    c.check("the final correct password is accepted (this is what the attacker wants)", final.status() === 200);
    await c.deliver({ ip, action: "login", outcome: "failure", n: 10 });
    await c.deliver({ ip, action: "login", outcome: "success", n: 1 });
    const failures = await c.soc.events({ source_ip: ip, action: "login", outcome: "failure" });
    c.adopt(String(failures[0].metadata.username));
    await c.detect();
    await c.expectAlert({ rule: "auth.repeated_failed_login", severity: "medium", minCount: 10 });
    await c.expectAlert({ rule: "auth.success_after_failures", severity: "high", minCount: 10 });
    await c.expectQuiet("auth.brute_force", "10 failures is below the 20 threshold");
  },

  B1: async (c, { browser }) => {
    const { ip, ctx } = await ipContext(browser);
    c.ips.add(ip);
    const page = await ctx.newPage();
    const email = await registerVerified(page);
    const visit = async (i: number) => { await c.pace(); const r = await page.goto("/admin"); c.check(`/admin request ${i} answered 404`, r?.status() === 404, String(r?.status())); };
    for (let i = 1; i <= 2; i++) await visit(i);
    c.attackDone();
    await c.deliver({ ip, action: "admin_access_denied", n: 2 });
    await adoptFrom(c, ip, "admin_access_denied");
    await c.detect();
    await c.expectQuiet("ecommerce.admin_access_abuse", "2 refusals is one below the threshold of 3");
    await visit(3);
    await c.deliver({ ip, action: "admin_access_denied", n: 3 });
    await c.detect();
    await c.expectAlert({ rule: "ecommerce.admin_access_abuse", severity: "medium", count: 3, label: "at the threshold" });
    for (let i = 4; i <= 10; i++) await visit(i);
    c.attackDone();
    await c.deliver({ ip, action: "admin_access_denied", n: 10 });
    await c.detect();
    await c.expectAlert({ rule: "ecommerce.admin_access_abuse", severity: "high", count: 10, label: "escalation" });
    await c.expectAlert({ rule: "access.repeated_denied", severity: "low", count: 10, label: "existing per-address rule" });
    c.check("the customer's role is unchanged", (await testDb().user.findUniqueOrThrow({ where: { email } })).role === "CUSTOMER");
  },

  B2: async (c, { browser }) => {
    const product = await makeProduct({ stock: 10 });
    const admin = await roleContext(browser, "ADMIN");
    await admin.page.goto(`/admin/products/${product}/edit`);
    await hydrated(admin.page.getByRole("button", { name: "Apply change" }));
    await admin.page.getByLabel("Add or remove units").fill("1");
    const captured = await captureAction(admin.page, async () => { await admin.page.getByRole("button", { name: "Apply change" }).click(); }, "delta");
    const before = await stockOf(product);
    const { ip, ctx } = await ipContext(browser);
    c.ips.add(ip);
    const page = await ctx.newPage();
    await registerVerified(page);
    const texts: string[] = [];
    for (let i = 0; i < 3; i++) { await c.pace(); texts.push((await replay(ctx, captured)).text); }
    c.attackDone();
    c.check("the forged admin request never changed stock", texts.every((t) => !t.includes("Stock is now")) && (await stockOf(product)) === before, `stock ${before} -> ${await stockOf(product)}`);
    await c.deliver({ ip, action: "admin_action_denied", n: 3 });
    await adoptFrom(c, ip, "admin_action_denied");
    const denied = await c.soc.events({ source_ip: ip, action: "admin_action_denied" });
    c.check("denials record the refused permission and role, not a payload", denied.every((e) => e.metadata.permission === "inventory:adjust" && e.metadata.role === "CUSTOMER"));
    await c.detect();
    await c.expectAlert({ rule: "ecommerce.admin_access_abuse", severity: "medium", count: 3 });
  },

  C1: async (c, { browser }) => {
    const { owner, order } = await ownerWithOrder(browser);
    const { ip, ctx } = await ipContext(browser);
    c.ips.add(ip);
    const page = await ctx.newPage();
    await registerVerified(page);
    const probe = async (i: number) => {
      await c.pace();
      const r = await page.goto(`/account/orders/${order.id}`);
      const body = await page.content();
      c.check(`foreign order request ${i} answered 404 with no order data`, r?.status() === 404 && !body.includes(owner.email), String(r?.status()));
    };
    await probe(1); await probe(2);
    c.attackDone();
    await c.deliver({ ip, action: "customer_resource_access_denied", n: 2 });
    await adoptFrom(c, ip, "customer_resource_access_denied");
    await c.detect();
    await c.expectQuiet("ecommerce.resource_access_probing", "2 attempts is one below the threshold of 3");
    await probe(3);
    c.attackDone();
    await c.deliver({ ip, action: "customer_resource_access_denied", n: 3 });
    await c.detect();
    await c.expectAlert({ rule: "ecommerce.resource_access_probing", severity: "medium", count: 3 });
    const after = (await ordersOf(owner.email))[0];
    c.check("the victim's order is untouched", after.status === order.status && after.events.length === order.events.length);
    c.check("alert evidence does not name the foreign order", !JSON.stringify(await c.alerts()).includes(order.id));
    await owner.ctx.close();
  },

  D1: async (c, { browser }) => {
    const s = await shopper(c, browser);
    const fail = await refusals(s);
    for (let i = 1; i <= 3; i++) await fail(c, i);
    c.attackDone();
    c.check("refused attempts created no order", (await ordersOf(s.email)).length === 0);
    await c.deliver({ ip: s.ip, action: "checkout_failed", n: 3 });
    await c.deliver({ ip: s.ip, action: "checkout_flagged", n: 1 });
    await adoptFrom(c, s.ip, "checkout_failed");
    await c.detect();
    await c.expectAlert({ rule: "ecommerce.checkout_failure_burst", severity: "low", count: 3 });
    await c.expectQuiet("ecommerce.checkout_flagged", "APORIA's repeated-failure flag must not be alerted a second time");
    await placeOrder(s.page); // the shopper recovers: a genuine checkout
    c.check("the genuine checkout after the failures succeeded", (await ordersOf(s.email)).length === 1);
    await c.detect();
    await c.detect();
    await c.expectAlert({ rule: "ecommerce.checkout_failure_burst", severity: "low", count: 3, label: "unchanged after recovery and repeated detection runs" });
    await c.expectQuiet("ecommerce.checkout_flagged", "recovery must not add a flag alert");
  },

  D2: async (c, { browser }) => {
    const s = await shopper(c, browser, 6_000_000);
    await placeOrder(s.page);
    c.attackDone();
    c.check("APORIA flags the order but does not block it (test checkout)", (await ordersOf(s.email)).length === 1);
    await c.deliver({ ip: s.ip, action: "checkout_flagged", n: 1 });
    await adoptFrom(c, s.ip, "checkout_flagged");
    await c.detect();
    await c.expectAlert({ rule: "ecommerce.checkout_flagged", severity: "medium", count: 1 });
  },

  E1: async (c, { browser }) => {
    const { ip, ctx } = await ipContext(browser);
    c.ips.add(ip);
    const page = await ctx.newPage();
    const email = await registerVerified(page);
    const stockBefore = JSON.stringify(await testDb().inventoryItem.findUnique({ where: { productId: "prod_001" } }));
    await page.goto("/shop");
    await hydrated(page.getByRole("button", { name: ADD }));
    await accountReady(page);
    const add = await captureAction(page, async () => { await page.getByRole("button", { name: ADD }).click(); }, `"prod_001",1]`);
    const send = async (q: string) => { await c.pace(); const r = await replay(ctx, tamper(add, `"prod_001",1]`, `"prod_001",${q}]`)); c.check(`quantity ${q} rejected`, !r.text.includes("Added")); };
    await send("-5");
    c.attackDone();
    await c.deliver({ ip, action: "inventory_manipulation_attempt", n: 1 });
    await adoptFrom(c, ip, "inventory_manipulation_attempt");
    await c.detect();
    await c.expectQuiet("ecommerce.inventory_manipulation", "1 attempt is one below the threshold of 2");
    await send("9999");
    c.attackDone();
    await c.deliver({ ip, action: "inventory_manipulation_attempt", n: 2 });
    await c.detect();
    await c.expectAlert({ rule: "ecommerce.inventory_manipulation", severity: "low", count: 2, label: "at the threshold" });
    for (const q of ["1.5", "-1", "100000"]) await send(q);
    c.attackDone();
    await c.deliver({ ip, action: "inventory_manipulation_attempt", n: 5 });
    await c.detect();
    await c.expectAlert({ rule: "ecommerce.inventory_manipulation", severity: "medium", count: 5, label: "escalation" });
    c.check("the cart is unchanged", Object.keys(await cartOf(email)).length === 0);
    c.check("stock is unchanged", JSON.stringify(await testDb().inventoryItem.findUnique({ where: { productId: "prod_001" } })) === stockBefore);
  },

  F1: async (c, { browser }) => {
    const s = await shopper(c, browser, 50_000);
    await placeOrder(s.page);
    const [order] = await ordersOf(s.email);
    c.check("stock fell by one when the order was placed", (await stockOf(s.product)) === 19);
    await s.page.goto(`/account/orders/${order.id}`);
    await hydrated(s.page.getByRole("button", { name: "Cancel this order" }));
    await s.page.getByRole("button", { name: "Cancel this order" }).click();
    const cancel = await captureAction(s.page, async () => { await s.page.getByRole("button", { name: "Cancel order", exact: true }).click(); }, order.id);
    await c.pace();
    await replay(s.ctx, cancel); // the valid cancellation
    const cancelled = (await ordersOf(s.email))[0];
    c.check("the valid cancellation worked and restored stock once", cancelled.status === "CANCELLED" && (await stockOf(s.product)) === 20);
    const history = cancelled.events.length;
    await c.detect();
    await c.expectQuiet("ecommerce.order_transition_abuse", "a valid cancellation is not an abuse");
    for (let i = 1; i <= 2; i++) { await c.pace(); await replay(s.ctx, cancel); }
    c.attackDone();
    await c.deliver({ ip: s.ip, action: "order_transition_rejected", n: 2 });
    await adoptFrom(c, s.ip, "order_transition_rejected");
    await c.detect();
    await c.expectQuiet("ecommerce.order_transition_abuse", "2 rejections is one below the threshold of 3");
    await c.pace(); await replay(s.ctx, cancel);
    c.attackDone();
    await c.deliver({ ip: s.ip, action: "order_transition_rejected", n: 3 });
    await c.detect();
    await c.expectAlert({ rule: "ecommerce.order_transition_abuse", severity: "low", count: 3 });
    const end = (await ordersOf(s.email))[0];
    c.check("the order is still CANCELLED with no extra history", end.status === "CANCELLED" && end.events.length === history);
    c.check("stock was restored exactly once (not double-credited)", (await stockOf(s.product)) === 20);
  },

  G1: async (c, { browser }) => {
    const { owner, order } = await ownerWithOrder(browser);
    const ip = randomIp();
    c.ips.add(ip);
    const mk = async () => { const ctx = await newContext(browser, { "x-forwarded-for": ip }); const page = await ctx.newPage(); const email = await registerVerified(page); return { ctx, page, email }; };
    const x = await mk();
    const y = await mk();
    const product = await makeProduct({ stock: 20, pricePaise: 120_000 });
    for (const u of [x, y]) { await seedAddress(u.email); await seedCart(u.email, [{ productId: product, quantity: 1 }]); }
    // the bystander shops normally on the same address
    await y.page.goto("/account");
    await placeOrder(y.page);
    // the attacker
    const fail = await refusals({ ...x, ip, product, price: 120_000 });
    for (let i = 0; i < 3; i++) { await c.pace(); const r = await x.page.goto("/admin"); c.check("admin refused", r?.status() === 404); }
    for (let i = 0; i < 3; i++) { await c.pace(); const r = await x.page.goto(`/account/orders/${order.id}`); c.check("foreign order refused", r?.status() === 404); }
    for (let i = 1; i <= 3; i++) await fail(c, i);
    c.attackDone();
    await c.deliver({ ip, action: "admin_access_denied", n: 3 });
    await c.deliver({ ip, action: "customer_resource_access_denied", n: 3 });
    await c.deliver({ ip, action: "checkout_failed", n: 3 });
    await adoptFrom(c, ip, "admin_access_denied");
    const all = new Set((await c.soc.events({ source_ip: ip })).map((e) => String(e.metadata.username)));
    all.delete(c.handle ?? "");
    const bystander = [...all][0];
    c.check("two different account handles share the address", all.size === 1 && Boolean(bystander));
    await c.detect();
    await c.expectAlert({ rule: "ecommerce.admin_access_abuse", severity: "medium", count: 3 });
    await c.expectAlert({ rule: "ecommerce.resource_access_probing", severity: "medium", count: 3 });
    await c.expectAlert({ rule: "ecommerce.checkout_failure_burst", severity: "low", count: 3 });
    await c.soc.correlate();
    const incidents = (await c.soc.incidents()).filter((i) => i.entities.users.includes(c.handle ?? ""));
    c.check("exactly one incident groups the attacker's alerts", incidents.length === 1 && incidents[0].alert_count >= 2, `${incidents.length} incident(s), ${incidents[0]?.alert_count ?? 0} alerts`);
    c.check("the bystander has no alert and is in no incident", (await c.soc.alerts()).every((a) => !a.entities.users.includes(bystander)) && (await c.soc.incidents()).every((i) => !i.entities.users.includes(bystander)));
    c.check("the bystander's order succeeded", (await ordersOf(y.email)).length === 1);
    c.check("the victim's order is untouched", (await ordersOf(owner.email))[0].status === order.status);
    // duplicate delivery: the same events are sent a second time by APORIA's real sender
    const before = await c.soc.events({ source_ip: ip });
    const alertsBefore = (await c.alerts()).map((a) => `${a.id}:${a.count}`).sort();
    const dupBefore = (await c.soc.sourceStats()).duplicates ?? 0;
    const requeued = await testDb().securityEventOutbox.updateMany({ where: { sourceIp: ip, status: "SENT" }, data: { status: "PENDING", sentAt: null, attempts: 0, nextAttemptAt: new Date(Date.now() - 1000), lockedUntil: null } });
    const cron = readSecret("SOC_E2E_CRON_FILE");
    await expect.poll(async () => {
      await testDb().securityEventOutbox.updateMany({ where: { sourceIp: ip, status: "PENDING" }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
      expect((await fetch(`${ORIGIN}/api/internal/soc/drain`, { method: "POST", headers: { authorization: `Bearer ${cron}` } })).status).toBe(200);
      return testDb().securityEventOutbox.count({ where: { sourceIp: ip, status: { in: ["PENDING", "DEAD"] } } });
    }, { timeout: 90_000, intervals: [2_000] }).toBe(0);
    const dupAfter = (await c.soc.sourceStats()).duplicates ?? 0;
    c.check(`SOC-Lite counted ${requeued.count} duplicates and stored none twice`, dupAfter - dupBefore >= requeued.count && (await c.soc.events({ source_ip: ip })).length === before.length, `duplicates +${dupAfter - dupBefore} of ${requeued.count}`);
    await c.detect();
    await c.detect();
    const alertsAfter = (await c.alerts()).map((a) => `${a.id}:${a.count}`).sort();
    c.check("alert ids and counts are identical after the duplicate delivery", JSON.stringify(alertsAfter) === JSON.stringify(alertsBefore));
    await owner.ctx.close();
  },

  V1: async (c, { browser }) => {
    const s = await shopper(c, browser);
    const fail = await refusals(s);
    const handlesToIps = [randomIp(), randomIp(), randomIp()];
    let n = 0;
    for (const ip of handlesToIps) {
      c.ips.add(ip);
      const ctx = await newContext(browser, { "x-forwarded-for": ip });
      await c.pace();
      c.check(`the account signs in from ${ip}`, (await signInApi(ctx, s.email, PASSWORD)).status() === 200);
      for (let k = 0; k < 2; k++) await fail(c, ++n, ctx);
      await ctx.close();
    }
    c.attackDone();
    await c.deliver({ ip: handlesToIps[2], action: "checkout_failed", n: 2 });
    for (const ip of handlesToIps) await c.deliver({ ip, action: "login", outcome: "success", n: 1 });
    await adoptFrom(c, handlesToIps[0], "checkout_failed");
    await c.detect();
    await c.expectAlert({ rule: "ecommerce.checkout_failure_burst", severity: "medium", count: 6, label: "one alert for the account, not one per address" });
    await c.expectAlert({ rule: "auth.multiple_source_ips", severity: "medium", minCount: 3, label: "one account, several addresses" });
    const burst = (await c.alerts()).find((a) => a.rule_key === "ecommerce.checkout_failure_burst");
    c.check("the single alert spans all 3 addresses", Boolean(burst) && handlesToIps.every((ip) => burst?.entities.ips.includes(ip)));
    await c.expectQuiet("ecommerce.checkout_flagged", "the repeated-failure flag is not alerted twice");
  },

  V2: async (c, { browser }) => {
    const ip = randomIp();
    c.ips.add(ip);
    const users = [] as Shopper[];
    for (let i = 0; i < 3; i++) users.push(await shopper(c, browser, 120_000, ip));
    const fails = [] as ((c: Ctx, i: number, ctx?: BrowserContext) => Promise<void>)[];
    for (const u of users) fails.push(await refusals(u));
    for (let k = 0; k < 2; k++) for (let u = 0; u < 3; u++) await fails[u](c, k + 1);
    const guesses = [2, 2, 1];
    const statuses: number[] = [];
    for (let u = 0; u < 3; u++) for (let k = 0; k < guesses[u]; k++) { await c.pace(); statuses.push((await signInApi(users[u].ctx, users[u].email, `wrong-${u}-${k}`)).status()); }
    c.attackDone();
    c.check("5 wrong passwords across 3 accounts all rejected (401)", statuses.length === 5 && statuses.every((s) => s === 401), statuses.join(","));
    await c.deliver({ ip, action: "login", outcome: "failure", n: 5 });
    await c.deliver({ ip, action: "checkout_failed", n: 6 });
    const handles = new Set((await c.soc.events({ source_ip: ip, action: "checkout_failed" })).map((e) => String(e.metadata.username)));
    for (const h of handles) c.adopt(h);
    c.check("three distinct account handles", handles.size === 3);
    await c.detect();
    await c.expectAlert({ rule: "auth.repeated_failed_login", severity: "low", count: 5, label: "per-address rule: it sees 5 failures from one address" });
    await c.expectQuiet("ecommerce.checkout_failure_burst", "2 refusals per account: accounts are never combined");
    c.allowMultiple.add("ecommerce.checkout_failure_burst");
  },

  V3: async (c, { browser }) => {
    const ip = randomIp();
    c.ips.add(ip);
    const ctx = await newContext(browser, { "x-forwarded-for": ip });
    const page = await ctx.newPage();
    for (let i = 1; i <= 6; i++) {
      await c.pace();
      const r = await page.goto("/admin");
      c.check(`anonymous request ${i} did not reach the admin console`, r?.status() !== 200 || !(await page.content()).includes("Administration"));
    }
    c.attackDone();
    await sleep(8_000);
    const seen = await c.soc.events({ source_ip: ip });
    c.check("no event was generated (anonymous scanning is gated and deliberately unreported)", seen.length === 0, `${seen.length} event(s)`);
    c.note("This is a visibility gap by design, not a failure: SOC-Lite never learns about unauthenticated probing.");
    await ctx.close();
  },

  L1: async (c, { browser }) => {
    const { ip: ip0, ctx: ctx0 } = await ipContext(browser);
    c.ips.add(ip0);
    const page = await ctx0.newPage();
    const email = await registerVerified(page);
    await signOut(page);
    const spread = [ip0, randomIp(), randomIp()];
    const statuses: number[] = [];
    for (const ip of spread) {
      c.ips.add(ip);
      const ctx = ip === ip0 ? ctx0 : await newContext(browser, { "x-forwarded-for": ip });
      for (let k = 0; k < 2; k++) { await c.pace(); statuses.push((await signInApi(ctx, email, `spread-${k}`)).status()); }
      if (ctx !== ctx0) await ctx.close();
    }
    c.attackDone();
    c.check("every wrong password rejected (401)", statuses.every((s) => s === 401), statuses.join(","));
    await c.deliver({ ip: spread[2], action: "login", outcome: "failure", n: 2 });
    await c.deliver({ ip: ip0, action: "login", outcome: "failure", n: 2 });
    await adoptFrom(c, spread[1], "login");
    await c.detect();
    await c.expectAlert({ rule: "auth.repeated_failed_login", severity: "low", minCount: 5, label: "an analyst would want this account flagged" });
    c.note("Known gap: the default failed-login rules count per address, and the account-level long-horizon rules are disabled by default.");
  },

  S1: async (c) => {
    const handle = syntheticHandle();
    const ip = randomIp();
    c.ips.add(ip);
    c.adopt(handle);
    const run = `${c.sim.runId}-${ip.replace(/\./g, "-")}`;
    const mk = (n: number, agoMin: number) => syntheticEvent({ runId: run, n, action: "checkout_failed", handle, ip, agoMs: agoMin * 60_000, reason: "price_changed" });
    const [e1, e2, e3] = [mk(1, 25), mk(2, 24), mk(3, 26)];
    const first = await c.soc.send([e2, e1]); // newest first, both delayed
    c.check("first batch (2 delayed events, newest first) accepted", first.status === 201 && first.json.accepted === 2, JSON.stringify(first.json));
    c.attackDone();
    await c.deliver({ ip, action: "checkout_failed", n: 2 });
    await c.detect();
    await c.expectQuiet("ecommerce.checkout_failure_burst", "2 delayed events is one below the threshold of 3");
    const second = await c.soc.send([e3]); // older than both, arriving last
    c.check("third event (older than the first two) accepted", second.status === 201 && second.json.accepted === 1, JSON.stringify(second.json));
    await c.deliver({ ip, action: "checkout_failed", n: 3 });
    await c.detect();
    await c.expectAlert({ rule: "ecommerce.checkout_failure_burst", severity: "low", count: 3, label: "out-of-order arrival still reaches the threshold" });
    const id1 = (await c.alerts()).find((a) => a.rule_key === "ecommerce.checkout_failure_burst")?.id;
    const dup = await c.soc.send([e1, e2, e3]);
    c.check("re-delivering all three is answered as 3 duplicates, 0 accepted", dup.status === 201 && dup.json.duplicates === 3 && dup.json.accepted === 0, JSON.stringify(dup.json));
    await c.detect();
    await c.detect();
    const after = (await c.alerts()).filter((a) => a.rule_key === "ecommerce.checkout_failure_burst");
    c.check("duplicates changed neither the count nor the alert id", after.length === 1 && after[0].count === 3 && after[0].id === id1);
    c.check("only 3 events are stored", (await c.soc.events({ source_ip: ip })).length === 3);
  },

  N1: async (c, { browser }) => {
    const { ip, ctx } = await ipContext(browser);
    c.ips.add(ip);
    const page = await ctx.newPage();
    const email = await registerVerified(page);
    await signOut(page);
    await c.pace();
    expect((await signInApi(ctx, email, "one-typo-in-the-password")).status()).toBe(401);
    await c.pace();
    expect((await signInApi(ctx, email, PASSWORD)).status()).toBe(200);
    for (const path of ["/account", "/account/orders", "/account/addresses"]) { await c.pace(); const r = await page.goto(path); c.check(`${path} opens normally`, r?.status() === 200); }
    c.attackDone();
    await c.deliver({ ip, action: "login", outcome: "failure", n: 1 });
    await adoptFrom(c, ip, "login");
    await c.detect();
  },

  N2: async (c, { browser }) => {
    const s = await shopper(c, browser);
    await s.page.goto("/shop");
    await hydrated(s.page.getByRole("button", { name: ADD }));
    await accountReady(s.page);
    await c.pace();
    await s.page.getByRole("button", { name: ADD }).click(); // a valid add-to-cart
    await expect.poll(async () => Object.keys(await cartOf(s.email)).length).toBeGreaterThan(0);
    await seedCart(s.email, [{ productId: s.product, quantity: 1 }]);
    const fail = await refusals(s);
    await fail(c, 1); // one stale price
    await placeOrder(s.page);
    const [order] = await ordersOf(s.email);
    await s.page.goto(`/account/orders/${order.id}`);
    await hydrated(s.page.getByRole("button", { name: "Cancel this order" }));
    await s.page.getByRole("button", { name: "Cancel this order" }).click();
    await s.page.getByRole("button", { name: "Cancel order", exact: true }).click();
    await expect.poll(async () => (await ordersOf(s.email))[0].status).toBe("CANCELLED");
    c.attackDone();
    await c.deliver({ ip: s.ip, action: "checkout_failed", n: 1 });
    await adoptFrom(c, s.ip, "checkout_failed");
    await c.detect();
  },

  N3: async (c, { browser }) => {
    const { ip, ctx } = await ipContext(browser);
    c.ips.add(ip);
    const page = await ctx.newPage();
    const email = await registerVerified(page);
    await testDb().user.update({ where: { email }, data: { role: "ADMIN" } });
    const product = await makeProduct({ stock: 5 });
    await page.goto(`/admin/products/${product}/edit`);
    await hydrated(page.getByRole("button", { name: "Apply change" }));
    await page.getByLabel("Add or remove units").fill("1");
    await c.pace();
    await page.getByRole("button", { name: "Apply change" }).click();
    await expect(page.getByText("Stock is now 6.")).toBeVisible();
    c.attackDone();
    await c.deliver({ ip, action: "admin_action", n: 1 });
    await adoptFrom(c, ip, "admin_action");
    c.check("the admin change is stored in SOC-Lite as an event", (await c.soc.events({ source_ip: ip, action: "admin_action" })).length >= 1);
    await c.detect();
  },
};
