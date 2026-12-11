import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { PASSWORD, captureAction, newContext, registerVerified, replay, roleContext, tamper } from "../helpers/auth";
import { randomIp, testDb } from "../helpers/db";
import { makeProduct, ordersOf, seedAddress, seedCart } from "../helpers/shop";
import type { Soc } from "../helpers/soc-real";
import { hydrated } from "../helpers/ui";

/** Real storefront behaviour used by the Day 26 scenarios (the same pages and actions an attacker would reach). */
export const ORIGIN = process.env.PW_ORIGIN ?? "http://localhost:3100";
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const placeBtn = (page: Page) => page.getByRole("button", { name: /Place test order/ });
export const signInApi = (ctx: BrowserContext, email: string, password: string) => ctx.request.post("/api/auth/sign-in/email", { data: { email, password }, headers: { origin: ORIGIN } });
export const signOut = async (page: Page) => { await page.goto("/account"); await page.getByRole("button", { name: "Sign out" }).click(); await expect(page).toHaveURL(/\/$/); };

export type Actor = { ip: string; ctx: BrowserContext; page: Page; email: string; handle?: string };
/** A new verified customer on a given (or fresh) synthetic address. */
export async function customer(browser: Browser, ip = randomIp()): Promise<Actor> {
  const ctx = await newContext(browser, { "x-forwarded-for": ip });
  const page = await ctx.newPage();
  const email = await registerVerified(page);
  return { ip, ctx, page, email };
}
export async function withCart(a: Actor, price = 120_000) {
  const product = await makeProduct({ stock: 20, pricePaise: price });
  await seedAddress(a.email);
  await seedCart(a.email, [{ productId: product, quantity: 1 }]);
  return { product, price };
}
export async function placeOrder(page: Page) {
  await page.goto("/checkout");
  await hydrated(placeBtn(page));
  await placeBtn(page).click();
  await expect(page).toHaveURL(/\/checkout\/confirmation\//);
}
export async function victimOrder(browser: Browser) {
  const owner = await roleContext(browser, "CUSTOMER");
  const product = await makeProduct({ stock: 5 });
  await seedAddress(owner.email);
  await seedCart(owner.email, [{ productId: product, quantity: 1 }]);
  await placeOrder(owner.page);
  const [order] = await ordersOf(owner.email);
  return { owner, order };
}
export async function adminProbes(a: Actor, n: number) {
  for (let i = 0; i < n; i++) { expect((await a.page.goto("/admin"))?.status()).toBe(404); await sleep(120); }
}
export async function foreignOrderProbes(a: Actor, orderId: string, n: number) {
  for (let i = 0; i < n; i++) { expect((await a.page.goto(`/account/orders/${orderId}`))?.status()).toBe(404); await sleep(120); }
}
/** n refused checkouts (the real "place order" action replayed with a wrong total). */
export async function staleCheckouts(a: Actor, price: number, n: number, ctx: BrowserContext = a.ctx) {
  await a.page.goto("/checkout");
  await hydrated(placeBtn(a.page));
  const real = await captureAction(a.page, async () => { await placeBtn(a.page).click(); }, "idempotencyKey");
  for (let i = 1; i <= n; i++) {
    const r = await replay(ctx, tamper(real, `\r\n\r\n${price}\r\n`, `\r\n\r\n${price - i}\r\n`));
    expect(r.text).toContain("Prices or shipping changed");
    await sleep(120);
  }
}
export async function wrongPasswords(ctx: BrowserContext, email: string, n: number, tag = "guess") {
  const out: number[] = [];
  for (let i = 0; i < n; i++) { out.push((await signInApi(ctx, email, `${tag}-${i}-wrong`)).status()); await sleep(120); }
  return out;
}
export { PASSWORD };

/** The whole mixed attack by one account: refused admin pages, someone else's order, then manipulated checkouts. */
export async function mixedAttack(browser: Browser, order: { id: string }, ip = randomIp()) {
  const a = await customer(browser, ip);
  const { price } = await withCart(a);
  await adminProbes(a, 3);
  await foreignOrderProbes(a, order.id, 3);
  await staleCheckouts(a, price, 3);
  return a;
}
export async function awaitEvents(soc: Soc, ip: string, wanted: Record<string, number>, timeout = 90_000) {
  for (const [action, n] of Object.entries(wanted)) await soc.waitForEvents({ source_ip: ip, action }, n, timeout);
}
/** Marks this account's already-delivered events for another delivery attempt and drains the outbox (a real resend). */
export async function resend(ips: string[], cron: string) {
  const db = testDb();
  const n = await db.securityEventOutbox.updateMany({ where: { sourceIp: { in: ips }, status: "SENT" }, data: { status: "PENDING", sentAt: null, attempts: 0, nextAttemptAt: new Date(Date.now() - 1000), lockedUntil: null } });
  await expect.poll(async () => {
    await db.securityEventOutbox.updateMany({ where: { sourceIp: { in: ips }, status: "PENDING" }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
    expect((await fetch(`${ORIGIN}/api/internal/soc/drain`, { method: "POST", headers: { authorization: `Bearer ${cron}` } })).status).toBe(200);
    return db.securityEventOutbox.count({ where: { sourceIp: { in: ips }, status: { in: ["PENDING", "DEAD"] } } });
  }, { timeout: 90_000, intervals: [2_000] }).toBe(0);
  return n.count;
}
/** Drains pending outbox rows for these addresses until none are left (used after an outage). */
export async function drainAll(ips: string[], cron: string, timeout = 120_000) {
  const db = testDb();
  await expect.poll(async () => {
    await db.securityEventOutbox.updateMany({ where: { sourceIp: { in: ips }, status: "PENDING" }, data: { nextAttemptAt: new Date(Date.now() - 1000), lockedUntil: null } });
    await fetch(`${ORIGIN}/api/internal/soc/drain`, { method: "POST", headers: { authorization: `Bearer ${cron}` } }).catch(() => undefined);
    return db.securityEventOutbox.count({ where: { sourceIp: { in: ips }, status: { in: ["PENDING", "DEAD"] } } });
  }, { timeout, intervals: [3_000] }).toBe(0);
}
