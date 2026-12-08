import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { linkIn, waitForEmail } from "./mail";
import { randomIp, testDb, uniqueEmail } from "./db";
import { hydrated } from "./ui";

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
  const confirm = page.getByRole("button", { name: "Confirm email address" });
  await hydrated(confirm);
  await confirm.click();
  await expect(page.getByText("Email confirmed.")).toBeVisible();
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

/** A signed-in browser context for a verified account holding `role` (promoted straight in the database). */
export async function roleContext(browser: Browser, role: "CUSTOMER" | "STAFF" | "ADMIN") {
  const ctx = await newContext(browser);
  const page = await ctx.newPage();
  const email = await registerVerified(page);
  if (role !== "CUSTOMER") await setRole(email, role);
  return { ctx, page, email };
}

export type CapturedAction = { url: string; headers: Record<string, string>; body: Buffer };

/**
 * Lets the browser build a REAL Server Action request (correct encoding, ids and bound arguments), but
 * aborts it before it reaches the server. The captured request can then be replayed by anyone, exactly as an
 * attacker holding a copied request would.
 */
export async function captureAction(page: Page, trigger: () => Promise<void>, match?: string): Promise<CapturedAction> {
  let captured: CapturedAction | undefined;
  await page.route("**/*", async (route) => {
    const req = route.request();
    // `match` selects the one request of interest: pages also fire background actions (e.g. the cart sync after sign-in).
    if (req.method() === "POST" && req.headers()["next-action"] && (!match || (req.postDataBuffer() ?? Buffer.alloc(0)).toString("latin1").includes(match))) {
      const h = req.headers();
      captured = { url: req.url(), headers: { "content-type": h["content-type"], "next-action": h["next-action"], accept: h["accept"] ?? "text/x-component" }, body: req.postDataBuffer() ?? Buffer.alloc(0) };
      await route.abort();
    } else await route.continue();
  });
  await trigger();
  await expect.poll(() => captured, { timeout: 20_000 }).toBeTruthy(); // cart adds fire after a fly-to-cart animation
  await page.unroute("**/*");
  return captured!;
}

export async function replay(ctx: BrowserContext, a: CapturedAction): Promise<{ status: number; text: string }> {
  const res = await ctx.request.post(a.url, { data: a.body, headers: a.headers });
  return { status: res.status(), text: await res.text() };
}

/** Rewrites text inside a captured request body (e.g. swap a product id or quantity before replaying it). */
export function tamper(a: CapturedAction, from: string, to: string): CapturedAction {
  const text = a.body.toString("latin1");
  if (!text.includes(from)) throw new Error(`Captured request does not contain ${from}`);
  return { ...a, body: Buffer.from(text.replace(from, to), "latin1") };
}
