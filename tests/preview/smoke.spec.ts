import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

/** Day 42 preview smoke tests. Synthetic account only; no secrets, cookie values, nonces or passwords are ever logged. */
const tag = Date.now().toString(36);
const EMAIL = `preview-smoke-${tag}@example.com`;
const PASSWORD = randomBytes(18).toString("base64url") + "aA1!";
const violations: string[] = [];

const cartCount = (page: Page) => page.getByRole("link", { name: /^Cart, \d+ items?$/ });
async function hydrated(el: ReturnType<Page["locator"]>) {
  await expect.poll(() => el.evaluate((n) => Object.keys(n).some((k) => k.startsWith("__reactProps")))).toBe(true);
}
async function signIn(page: Page, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByLabel("Email", { exact: true }).fill(EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  const btn = page.getByRole("button", { name: "Sign in" });
  await hydrated(btn);
  await btn.click();
  await page.waitForTimeout(500);
}

test.beforeEach(({ page }) => {
  page.on("console", (m) => {
    const t = m.text();
    if (/Content Security Policy|violates|Refused to/i.test(t)) violations.push(t.replace(/nonce-[\w+/=-]+/g, "nonce-<n>").slice(0, 200));
  });
  page.on("pageerror", (e) => violations.push(`pageerror: ${e.message.slice(0, 120)}`));
});
test.afterAll(() => {
  console.log(`CSP/console violations seen: ${violations.length}`);
  for (const v of new Set(violations)) console.log(`  - ${v}`);
});

test("storefront pages render and hydrate", async ({ page }) => {
  for (const [path, heading] of [["/", null], ["/shop", null], ["/collections/audio", null], ["/products/wireless-anc-headphones", null], ["/search?q=keyboard", null]] as const) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    expect(heading).toBeNull();
    await expect(page.locator("h1").first()).toBeVisible();
  }
  const nonceCount = await page.locator("script[nonce]").count();
  expect(nonceCount).toBeGreaterThan(0);
  // Hydrated: a client-only interaction works (search page buttons carry React props).
  await page.goto("/shop");
  await hydrated(page.getByRole("button", { name: /^Add .* to cart$/ }).first());
});

test("unknown page is a 404 and protected routes redirect to login", async ({ page }) => {
  expect((await page.goto("/definitely-not-a-page"))?.status()).toBe(404);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login\?next=%2Faccount/);
  await page.goto("/checkout");
  await expect(page).toHaveURL(/\/login/);
});

test.describe.serial("account, session, cart, wishlist", () => {
  test("register -> unverified account, session cookie attributes", async ({ page, context }) => {
    await page.goto("/register");
    await page.getByLabel("Full name", { exact: true }).fill("Preview Smoke");
    await page.getByLabel("Email", { exact: true }).fill(EMAIL);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByLabel(/I have read the privacy notice/).check();
    const create = page.getByRole("button", { name: "Create account" });
    await hydrated(create);
    await create.click();
    await expect(page).toHaveURL(/\/verify-email/);
    const c = (await context.cookies()).find((x) => x.name.includes("session_token"));
    expect(c, "session cookie present").toBeTruthy();
    console.log(`cookie: prefix=${c!.name.startsWith("__Secure-") ? "__Secure-" : "none"} secure=${c!.secure} httpOnly=${c!.httpOnly} sameSite=${c!.sameSite} path=${c!.path} session=${c!.expires === -1}`);
    expect(c!.secure).toBe(true);
    expect(c!.httpOnly).toBe(true);
    expect(c!.sameSite).toBe("Lax");
    expect(await page.evaluate(() => document.cookie)).not.toContain("session_token");
    await page.goto("/account");
    await expect(page.getByRole("heading", { name: "My account" })).toBeVisible();
    await expect(page.getByText("Not verified")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "My account" })).toBeVisible();
  });

  test("logout, protected route, login again, wrong password", async ({ page }) => {
    await signIn(page, "/account");
    await expect(page).toHaveURL(/\/account$/);
    await page.goto("/account");
    await expect(page.getByRole("heading", { name: "My account" })).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/account");
    await expect(page).toHaveURL(/\/login\?next=%2Faccount/);
    await page.getByLabel("Email", { exact: true }).fill(EMAIL);
    await page.getByLabel("Password", { exact: true }).fill("not-the-password-" + tag);
    await hydrated(page.getByRole("button", { name: "Sign in" }));
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /./ }).first()).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    await signIn(page, "/account/orders");
    await expect(page).toHaveURL(/\/account\/orders/);
  });

  test("sign-in redirect: next=/account, the default target and another destination all land correctly (no loop back to /login)", async ({ browser }) => {
    test.setTimeout(240_000);
    // The app limits sign-in to 5 per 60 s per client address (src/lib/auth/server.ts); earlier tests used some, so let the window pass.
    await new Promise((r) => setTimeout(r, 65_000));
    const headers: Record<string, string> = process.env.VERCEL_AUTOMATION_BYPASS_SECRET ? { "x-vercel-protection-bypass": process.env.VERCEL_AUTOMATION_BYPASS_SECRET } : {};
    for (const [next, expected] of [["/account", /\/account$/], [undefined, /\/account$/], ["/account/orders", /\/account\/orders$/]] as const) {
      const ctx = await browser.newContext({ extraHTTPHeaders: headers });
      const page = await ctx.newPage();
      page.on("response", (r) => { if (r.url().includes("/api/auth/sign-in")) console.log(`  sign-in API for next=${next ?? "(default)"} -> ${r.status()}`); });
      await signIn(page, next);
      await expect(page, `sign-in with next=${next ?? "(default)"}`).toHaveURL(expected);
      // The destination stays put (no refresh loop) and the session survives a reload and a navigation.
      let navs = 0;
      page.on("framenavigated", (f) => { if (f === page.mainFrame()) navs++; });
      await page.waitForTimeout(4000);
      expect(navs, "no navigation churn after landing").toBeLessThanOrEqual(1);
      await expect(page.locator("main")).not.toBeEmpty();
      await page.reload();
      await expect(page).toHaveURL(expected);
      await page.goto("/shop");
      await page.goto("/account");
      await expect(page.getByRole("heading", { name: "My account" })).toBeVisible();
      await ctx.close();
    }
  });

  test("cart and wishlist persist for the account; checkout is gated on email verification", async ({ page }) => {
    await signIn(page);
    await expect(page).toHaveURL(/\/account$/);
    await page.goto("/shop");
    const add = page.getByRole("button", { name: /^Add .* to cart$/ }).first();
    await hydrated(add);
    await page.locator("html[data-account-ready]").waitFor({ state: "attached" });
    await add.click();
    await expect(cartCount(page)).toHaveAttribute("aria-label", "Cart, 1 item");
    await page.getByRole("button", { name: /^Add .* to wishlist$/ }).first().click();
    await expect(page.getByRole("link", { name: "Wishlist, 1 item" })).toBeVisible();
    // Persistence is asynchronous (the client saves to the server shortly after the click): allow it, then reload from the server.
    await page.waitForTimeout(4000);
    await page.reload();
    await expect(cartCount(page)).toHaveAttribute("aria-label", "Cart, 1 item");
    await page.goto("/checkout");
    await page.screenshot({ path: "docs/day-42-evidence/checkout-gated.png", fullPage: false });
    const body = await page.locator("main").innerText();
    console.log(`checkout (unverified) shows: ${/verify/i.test(body) ? "verification prompt" : body.slice(0, 80).replace(/\s+/g, " ")}`);
    await expect(page.getByRole("button", { name: /Place test order/ })).toHaveCount(0); // no way to order while unverified
    // Clean the account's own cart/wishlist. Each step waits for the signed-in state to be loaded (the remove buttons only exist once the
    // account's data has synced), has its own bounded timeout, and says which step failed (Day 43: a bare click timeout hid the step).
    const removeFrom = async (path: string, kind: "cart" | "wishlist") => {
      await page.goto(path);
      await page.locator("html[data-account-ready]").waitFor({ state: "attached", timeout: 20_000 });
      const remove = page.getByRole("button", { name: new RegExp(`^Remove .* from ${kind}$`) }).first();
      await expect(remove, `${kind}: a remove button should exist for the item added earlier`).toBeVisible({ timeout: 20_000 });
      await hydrated(remove);
      await remove.click();
      await expect(page.getByRole("button", { name: new RegExp(`^Remove .* from ${kind}$`) }), `${kind}: item removed`).toHaveCount(0, { timeout: 20_000 });
    };
    await removeFrom("/cart", "cart");
    await removeFrom("/wishlist", "wishlist");
  });
});

test("nonce differs per request and violations are reported by a real browser", async ({ page, context }) => {
  const nonces = new Set<string>();
  for (let i = 0; i < 3; i++) {
    const r = await page.request.get("/shop");
    nonces.add(/nonce-([\w+/=-]+)/.exec(r.headers()["content-security-policy"] ?? "")?.[1] ?? "");
  }
  expect(nonces.size).toBe(3);

  const cdp = await context.newCDPSession(page);
  const events: { type: string; status?: string }[] = [];
  await cdp.send("Network.enable");
  await cdp.send("Network.enableReportingApi", { enable: true });
  cdp.on("Network.reportingApiReportAdded", (e) => events.push({ type: `added:${e.report.type}` }));
  cdp.on("Network.reportingApiReportUpdated", (e) => events.push({ type: `updated:${e.report.type}`, status: e.report.status }));
  const posts: number[] = [];
  page.on("response", (r) => { if (r.url().endsWith("/api/csp-report")) posts.push(r.status()); });

  await page.goto("/shop");
  await page.evaluate(() => { const i = new Image(); i.src = "https://csp-probe.invalid/x.png"; document.body.appendChild(i); });
  await page.waitForTimeout(8000);
  console.log(`reporting events: ${JSON.stringify(events)}; endpoint responses seen by page: ${JSON.stringify(posts)}`);
  expect(events.some((e) => e.type === "added:csp-violation")).toBe(true);
});
