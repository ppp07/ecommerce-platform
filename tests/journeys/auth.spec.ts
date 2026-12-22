import { expect, test } from "@playwright/test";

import { PASSWORD, newContext, register, signIn, verifyEmail } from "../helpers/auth";
import { cleanupTestData, randomIp, testDb, uniqueEmail } from "../helpers/db";
import { linkIn, waitForEmail } from "../helpers/mail";

test.afterAll(() => cleanupTestData());

test.describe("registration, verification, sessions", () => {
  test("register, verify by email, sign out, sign back in; the session survives reloads", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const { email, started } = await register(page, { name: "Asha Rao" });

    // Signed in immediately, but unverified.
    await page.goto("/account");
    await expect(page.getByRole("heading", { name: "My account" })).toBeVisible();
    await expect(page.getByText("Verify your email to place orders.")).toBeVisible();
    await expect(page.getByText("Not verified")).toBeVisible();

    await verifyEmail(page, email, started);
    await page.goto("/account");
    await expect(page.getByText("Verified", { exact: true })).toBeVisible();
    await expect(page.getByText("Verify your email to place orders.")).toHaveCount(0);

    // Persistence across reload and a second tab.
    await page.reload();
    await expect(page.getByRole("heading", { name: "My account" })).toBeVisible();
    const tab = await ctx.newPage();
    await tab.goto("/account");
    await expect(tab.getByRole("heading", { name: "My account" })).toBeVisible();

    // Sign out ends the session everywhere in this browser.
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await tab.goto("/account");
    await expect(tab).toHaveURL(/\/login\?next=%2Faccount/);

    // Sign back in and land on the requested page.
    await signIn(page, email, PASSWORD, "/account/orders");
    await expect(page).toHaveURL(/\/account\/orders/);
    await ctx.close();
  });

  test("signing in with next=/account lands on the account page (no redirect loop with the client router cache)", async ({ browser }) => {
    // Found on the Day 42 preview: the signed-out header prefetches /account, whose answer is a redirect to /login; reusing that
    // cached answer after sign-in left the visitor on /login (and looping). A hard navigation after sign-in avoids stale client state.
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const { email } = await register(page);
    await page.goto("/account");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await signIn(page, email, PASSWORD, "/account");
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole("heading", { name: "My account" })).toBeVisible();
    await ctx.close();
  });

  test("the session cookie is http-only and SameSite=Lax, and is revoked server-side on sign-out", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    await register(page);
    const cookie = (await ctx.cookies()).find((c) => c.name.includes("session_token"));
    expect(cookie, "session cookie").toBeTruthy();
    expect(cookie!.httpOnly).toBe(true);
    expect(cookie!.sameSite).toBe("Lax");
    // JavaScript cannot read it.
    expect(await page.evaluate(() => document.cookie)).not.toContain("session_token");

    const stolen = `${cookie!.name}=${cookie!.value}`;
    await page.goto("/account");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    // Replaying the old cookie after sign-out must not authenticate.
    const res = await ctx.request.get("/api/auth/get-session", { headers: { cookie: stolen } });
    expect(await res.json()).toBeNull();
    await ctx.close();
  });

  test("no password or token is ever stored in plaintext or returned by the API", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const { email } = await register(page);
    const user = await testDb().user.findUniqueOrThrow({ where: { email }, include: { accounts: true } });
    expect(user.accounts[0].password).toBeTruthy();
    expect(user.accounts[0].password).not.toContain(PASSWORD);
    expect(user.accounts[0].password!.length).toBeGreaterThan(40);
    const session = await (await ctx.request.get("/api/auth/get-session")).text();
    expect(session).not.toMatch(/password|hash|secret/i);
    await ctx.close();
  });

  test("privacy consent is recorded; marketing consent is optional and off by default", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    await page.goto("/register");
    await expect(page.getByLabel(/Email me occasional news/)).not.toBeChecked();
    await expect(page.getByLabel(/I have read the privacy notice/)).toBeVisible();
    const { email } = await register(page);
    const u = await testDb().user.findUniqueOrThrow({ where: { email } });
    expect(u.marketingConsent).toBe(false);
    expect(u.marketingConsentAt).toBeNull();
    expect(u.privacyAcceptedAt).not.toBeNull();
    await ctx.close();

    const ctx2 = await newContext(browser);
    const p2 = await ctx2.newPage();
    const { email: e2 } = await register(p2, { marketing: true });
    const u2 = await testDb().user.findUniqueOrThrow({ where: { email: e2 } });
    expect(u2.marketingConsent).toBe(true);
    expect(u2.marketingConsentAt).not.toBeNull();
    await ctx2.close();
  });
});

test.describe("failures and unauthorized access", () => {
  test("wrong password gets a generic error and unknown email looks identical", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const { email } = await register(page);
    await ctx.clearCookies();

    await signIn(page, email, "definitely the wrong password");
    await expect(page.locator("p[role=alert]")).toHaveText("Email or password is incorrect.");
    await signIn(page, uniqueEmail("ghost"), "definitely the wrong password");
    await expect(page.locator("p[role=alert]")).toHaveText("Email or password is incorrect.");
    await ctx.close();
  });

  test("sign-in is rate limited", async ({ browser }) => {
    const ctx = await newContext(browser);
    const statuses: number[] = [];
    for (let i = 0; i < 8; i++) {
      const r = await ctx.request.post("/api/auth/sign-in/email", { data: { email: uniqueEmail("rl"), password: "wrong password here" } });
      statuses.push(r.status());
    }
    expect(statuses).toContain(429);
    expect(statuses.slice(0, 4).every((s) => s !== 429)).toBe(true);
    await ctx.close();
  });

  test("weak, common and email-derived passwords are rejected; registration needs the privacy box", async ({ browser }) => {
    const ctx = await newContext(browser);
    const api = (data: Record<string, unknown>) => ctx.request.post("/api/auth/sign-up/email", { data });
    const email = uniqueEmail("pw");
    const base = { name: "T", email, acceptPrivacy: true };
    expect((await api({ ...base, password: "short" })).status()).toBe(400);
    expect((await api({ ...base, password: "password123" })).status()).toBe(400);
    expect((await api({ ...base, password: `${email.split("@")[0]}xx` })).status()).toBe(400);
    expect((await api({ ...base, password: PASSWORD, acceptPrivacy: false })).status()).toBe(400);
    expect((await api({ name: "T", email, password: PASSWORD })).status()).toBe(400);
    expect(await testDb().user.count({ where: { email } })).toBe(0);
    await ctx.close();
  });

  test("a client cannot grant itself a role at registration (mass assignment)", async ({ browser }) => {
    const ctx = await newContext(browser);
    const email = uniqueEmail("mass");
    const res = await ctx.request.post("/api/auth/sign-up/email", { data: { name: "Mallory", email, password: PASSWORD, acceptPrivacy: true, role: "ADMIN", emailVerified: true } });
    const u = await testDb().user.findUnique({ where: { email } });
    if (res.ok()) {
      expect(u?.role).toBe("CUSTOMER");
      expect(u?.emailVerified).toBe(false);
    } else {
      expect(u).toBeNull();
    }
    await ctx.close();
  });

  test("anonymous visitors are redirected away from account, checkout and admin", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    for (const [path, expected] of [["/account", /\/login\?next=%2Faccount/], ["/account/orders", /\/login\?next=%2Faccount%2Forders/], ["/checkout", /\/login\?next=%2Fcheckout/], ["/admin", /\/admin\/login/], ["/admin/products", /\/admin\/login/], ["/admin/orders", /\/admin\/login/]] as const) {
      await page.goto(path);
      await expect(page, path).toHaveURL(expected);
    }
    await ctx.close();
  });

  test("open redirects through ?next are ignored", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const { email } = await register(page);
    await ctx.clearCookies();
    await signIn(page, email, PASSWORD, "https://evil.example/phish");
    await expect(page).toHaveURL(/\/account$/);
    await ctx.clearCookies();
    await signIn(page, email, PASSWORD, "//evil.example");
    await expect(page).toHaveURL(/\/account$/);
    await ctx.close();
  });
});

test.describe("password reset", () => {
  test("reset by email link: single-use, revokes other sessions, same message for unknown emails", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const { email } = await register(page);
    // A second device signed in before the reset.
    const other = await newContext(browser);
    const op = await other.newPage();
    await signIn(op, email);
    await expect(op).toHaveURL(/\/account/);

    const fresh = await newContext(browser);
    const fp = await fresh.newPage();
    const started = Date.now() - 1000;
    await fp.goto("/forgot-password");
    await fp.getByLabel("Email", { exact: true }).fill(email);
    await fp.getByRole("button", { name: "Send reset link" }).click();
    const msg = "If an account exists for that email, a reset link is on its way. The link works for 1 hour.";
    await expect(fp.locator("p[role=status]")).toHaveText(msg);

    await fp.goto("/forgot-password");
    await fp.getByLabel("Email", { exact: true }).fill(uniqueEmail("nobody"));
    await fp.getByRole("button", { name: "Send reset link" }).click();
    await expect(fp.locator("p[role=status]")).toHaveText(msg);

    const link = linkIn(await waitForEmail(email, "Reset your APORIA password", { after: started }));
    await fp.goto(link);
    await fp.getByLabel("New password", { exact: true }).fill("a brand new passphrase 2026");
    await fp.getByRole("button", { name: "Set new password" }).click();
    await expect(fp).toHaveURL(/\/login\?reset=1/);
    await expect(fp.locator("p[role=status]")).toContainText("Password updated");

    // The link cannot be reused.
    await fp.goto(link);
    await expect(fp.locator("p[role=alert]")).toContainText("expire");
    await expect(fp.getByLabel("New password", { exact: true })).toHaveCount(0);

    // Old password fails, new one works; the other device was signed out.
    await ctx.clearCookies();
    await signIn(page, email, PASSWORD);
    await expect(page.locator("p[role=alert]")).toHaveText("Email or password is incorrect.");
    await signIn(page, email, "a brand new passphrase 2026");
    await expect(page).toHaveURL(/\/account/);
    await op.goto("/account");
    await expect(op).toHaveURL(/\/login/);
    await ctx.close(); await other.close(); await fresh.close();
  });
});

test("verification emails can be re-sent, but only a few times (rate limited)", async ({ browser }) => {
  const ctx = await newContext(browser);
  const page = await ctx.newPage();
  const { email } = await register(page);
  const statuses: number[] = [];
  for (let i = 0; i < 5; i++) {
    const r = await ctx.request.post("/api/auth/send-verification-email", { data: { email, callbackURL: "/account" } });
    statuses.push(r.status());
  }
  expect(statuses).toContain(429);
  await ctx.close();
  void randomIp;
});
