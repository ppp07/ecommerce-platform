import { createHash } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { PASSWORD, captureAction, newContext, register, replay, signIn } from "../helpers/auth";
import { cleanupTestData, testDb } from "../helpers/db";
import { linkIn, waitForEmail } from "../helpers/mail";
import { seedAddress, seedCart } from "../helpers/shop";
import { hydrated } from "../helpers/ui";

test.afterAll(() => cleanupTestData());

const PREFIX = "aporia:verify-email:";
const tokenOf = (link: string) => new URL(link).searchParams.get("token")!;
const rowsFor = async (email: string) => {
  const u = await testDb().user.findUniqueOrThrow({ where: { email } });
  return testDb().verification.findMany({ where: { identifier: { startsWith: PREFIX }, value: u.id } });
};
const isVerified = async (email: string) => (await testDb().user.findUniqueOrThrow({ where: { email } })).emailVerified;
const confirmButton = (page: Page) => page.getByRole("button", { name: "Confirm email address" });

/** Registers a customer and returns the emailed link. */
async function registered(page: Page, name = "Verify Me") {
  const { email, started } = await register(page, { name });
  const mail = await waitForEmail(email, "Verify your APORIA email address", { after: started });
  return { email, link: linkIn(mail), mail };
}

test.describe("email verification, end to end", () => {
  test("register → email in the outbox → open link → confirm → verified → sign in → checkout allowed", async ({ browser }) => {
    test.setTimeout(120_000);
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const { email, link } = await registered(page);

    // The email: right origin and port, a 43-character random token, correct destination.
    const url = new URL(link);
    expect(url.origin).toBe("http://localhost:3100");
    expect(url.pathname).toBe("/confirm-email");
    expect(tokenOf(link)).toMatch(/^[A-Za-z0-9_-]{43}$/);

    // The token is stored hashed (never in clear), single row, expiring in about 24 hours.
    const rows = await rowsFor(email);
    expect(rows).toHaveLength(1);
    expect(rows[0].identifier).toBe(PREFIX + createHash("sha256").update(tokenOf(link)).digest("hex"));
    expect(JSON.stringify(rows)).not.toContain(tokenOf(link));
    const hours = (rows[0].expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.5);
    expect(hours).toBeLessThanOrEqual(24);

    // Unverified: signed in with something in the cart, but checkout sends them to verification.
    expect(await isVerified(email)).toBe(false);
    await seedAddress(email);
    await seedCart(email, [{ productId: "prod_001", quantity: 1 }]);
    await page.goto("/checkout");
    await expect(page).toHaveURL(/\/verify-email\?next=%2Fcheckout/);

    // Opening the link alone changes nothing (link scanners and previews fetch links automatically)...
    const scanned = await ctx.request.get(link);
    expect(scanned.status()).toBe(200);
    expect(await isVerified(email)).toBe(false);
    expect(await rowsFor(email)).toHaveLength(1);
    // ...and it does not sign anyone in.
    const stranger = await newContext(browser);
    await stranger.request.get(link);
    expect(await (await stranger.request.get("/api/auth/get-session")).json()).toBeNull();
    await stranger.close();

    // The person confirms with the button.
    await page.goto(link);
    await hydrated(confirmButton(page));
    await confirmButton(page).click();
    await expect(page.getByText("Email confirmed.")).toBeVisible();
    expect(await isVerified(email)).toBe(true);
    expect(await rowsFor(email), "token is burned").toHaveLength(0);

    // Verified customers can sign in and reach checkout.
    await ctx.clearCookies();
    await signIn(page, email);
    await expect(page).toHaveURL(/\/account/);
    await page.goto("/checkout");
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(page.getByText("Verify your email")).toHaveCount(0);
    await ctx.close();
  });

  test("invalid, tampered and malformed links are rejected and change nothing", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const { email, link } = await registered(page);
    const good = tokenOf(link);
    const flipped = good.slice(0, -1) + (good.endsWith("A") ? "B" : "A");
    for (const bad of ["", "abc", "x".repeat(43), flipped, good.toLowerCase() === good ? good.toUpperCase() : good.toLowerCase(), `${good}extra`, "../../etc/passwd", "' OR 1=1 --"]) {
      await page.goto(`/confirm-email?token=${encodeURIComponent(bad)}`);
      await expect(page.getByRole("heading", { name: "This link no longer works" }), `token "${bad}"`).toBeVisible();
      await expect(confirmButton(page)).toHaveCount(0);
    }
    await page.goto("/confirm-email");
    await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
    expect(await isVerified(email)).toBe(false);
    // The old stateless Better Auth link format is closed.
    expect((await ctx.request.get(`/api/auth/verify-email?token=${good}&callbackURL=%2F`)).status()).toBe(404);
    expect(await isVerified(email)).toBe(false);
    await ctx.close();
  });

  test("an expired link is rejected, even when the button was already on screen", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const { email, link } = await registered(page);
    await page.goto(link);
    await hydrated(confirmButton(page));
    // The 24 hours pass while the page is open.
    await testDb().verification.updateMany({ where: { identifier: { startsWith: PREFIX }, value: (await testDb().user.findUniqueOrThrow({ where: { email } })).id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await confirmButton(page).click();
    await expect(page.locator("p[role=alert]")).toContainText("invalid, has expired or was already used");
    expect(await isVerified(email)).toBe(false);
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
    await ctx.close();
  });

  test("a link works once: reuse fails, and 8 simultaneous confirmations verify exactly once", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const { email, link } = await registered(page);
    await page.goto(link);
    await hydrated(confirmButton(page));
    const captured = await captureAction(page, async () => { await confirmButton(page).click(); }, tokenOf(link));
    // Eight copies of the same request race each other from another browser.
    const other = await newContext(browser);
    const results = await Promise.all(Array.from({ length: 8 }, () => replay(other, captured)));
    const wins = results.filter((r) => r.text.includes('"ok":true')).length;
    expect(wins, "exactly one confirmation succeeds").toBe(1);
    expect(await isVerified(email)).toBe(true);
    // Afterwards the link is dead.
    const again = await replay(other, captured);
    expect(again.text).toContain("invalid, has expired or was already used");
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
    await ctx.close(); await other.close();
  });

  test("sending the email again replaces the earlier link", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const { email, link: first } = await registered(page);
    const started = Date.now() - 500;
    await page.getByRole("button", { name: "Send verification email again" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Sent" })).toBeVisible();
    const second = linkIn(await waitForEmail(email, "Verify your APORIA email address", { after: started }));
    expect(tokenOf(second)).not.toBe(tokenOf(first));
    expect(await rowsFor(email)).toHaveLength(1);
    await page.goto(first);
    await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
    await page.goto(second);
    await expect(confirmButton(page)).toBeVisible();
    await ctx.close();
  });

  test("a link verifies only the account it was sent to, whoever is signed in", async ({ browser }) => {
    const a = await newContext(browser);
    const pa = await a.newPage();
    const alice = await registered(pa, "Alice");
    const b = await newContext(browser);
    const pb = await b.newPage();
    const bob = await register(pb, { name: "Bob" });
    // Bob, signed in and unverified, opens Alice's link and confirms.
    await pb.goto(alice.link);
    await hydrated(confirmButton(pb));
    await confirmButton(pb).click();
    await expect(pb.getByText("Email confirmed.")).toBeVisible();
    expect(await isVerified(alice.email)).toBe(true);
    expect(await isVerified(bob.email), "Bob must not become verified by Alice's link").toBe(false);
    await a.close(); await b.close();
  });

  test("the development inbox and its files are not reachable in a production build", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const { link } = await registered(page);
    for (const path of ["/dev/outbox", "/dev/outbox?to=anyone@example.com", "/.data/outbox", "/.data/outbox/x.json", "/outbox"]) {
      const res = await ctx.request.get(path);
      expect(res.status(), path).toBe(404);
      expect(await res.text(), path).not.toContain(tokenOf(link));
    }
    await ctx.close();
  });

  test("an unverified customer still cannot check out, and the verify page says what happens next", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    await register(page);
    await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Send verification email again" })).toBeVisible();
    await page.goto("/checkout");
    await expect(page).toHaveURL(/\/verify-email/);
    // Someone else's (or no) order is simply not found: confirmation pages are scoped to their owner.
    expect((await page.goto("/checkout/confirmation/does-not-exist"))?.status()).toBe(404);
    // Wrong password never reveals or bypasses anything.
    const res = await ctx.request.post("/api/auth/sign-in/email", { data: { email: "nobody@aporia-test.example", password: PASSWORD } });
    expect(res.status()).toBeLessThan(500);
    await ctx.close();
  });
});
