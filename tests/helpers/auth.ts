import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { linkIn, waitForEmail } from "./mail";
import { randomIp, testDb, uniqueEmail } from "./db";

export const PASSWORD = "correct horse battery staple";

/** Fresh browser context with its own IP bucket for the rate limiter. */
export async function newContext(browser: Browser, extra: Record<string, string> = {}): Promise<BrowserContext> {
  return browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": randomIp(), ...extra } });
}

export async function register(page: Page, opts: { email?: string; name?: string; password?: string; marketing?: boolean } = {}) {
  const email = opts.email ?? uniqueEmail();
  await page.goto("/register");
  await page.getByLabel("Full name", { exact: true }).fill(opts.name ?? "Test Customer");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(opts.password ?? PASSWORD);
  await page.getByLabel(/I have read the privacy notice/).check();
  if (opts.marketing) await page.getByLabel(/Email me occasional news/).check();
  const started = Date.now() - 1000;
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/verify-email/);
  return { email, started };
}

export async function verifyEmail(page: Page, email: string, started: number) {
  const mail = await waitForEmail(email, "Verify your APORIA email", { after: started });
  await page.goto(linkIn(mail));
  await expect.poll(async () => (await testDb().user.findUnique({ where: { email } }))?.emailVerified).toBe(true);
}

/** Registers, verifies and leaves the page signed in. */
export async function registerVerified(page: Page, opts: { email?: string; name?: string } = {}) {
  const r = await register(page, opts);
  await verifyEmail(page, r.email, r.started);
  return r.email;
}

export async function signIn(page: Page, email: string, password = PASSWORD, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Promotes an existing (test) account to a role. Test helper only: clients can never do this. */
export async function setRole(email: string, role: "CUSTOMER" | "STAFF" | "ADMIN") {
  await testDb().user.update({ where: { email }, data: { role, emailVerified: true } });
}
