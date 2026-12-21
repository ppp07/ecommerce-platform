import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { PASSWORD, captureAction, newContext, replay, roleContext, signIn } from "../helpers/auth";
import { cleanupTestData, testDb } from "../helpers/db";
import { hydrated } from "../helpers/ui";

/**
 * Account disable capability (Day 38). Real browser, real Server Actions, real database.
 * Disabled means: signed out everywhere at once, unable to sign in, refused on every authenticated request,
 * only ADMIN can change it, and the last active administrator can never be disabled.
 */
test.afterAll(() => cleanupTestData());

const statusOf = async (email: string) => (await testDb().user.findUniqueOrThrow({ where: { email } })).status;
const sessionsOf = async (email: string) => testDb().session.count({ where: { user: { email } } });

/** Disables `email` through the admin console exactly as a person would. */
async function disableThroughUi(page: Page, email: string, note?: string) {
  await page.goto("/admin/customers");
  const trigger = page.getByRole("button", { name: `Disable ${email}`, exact: true });
  await hydrated(trigger);
  await trigger.click();
  if (note) await page.getByLabel("Note for the audit log (optional)").fill(note);
  await page.getByRole("button", { name: "Disable account", exact: true }).click();
  await expect.poll(() => statusOf(email)).toBe("DISABLED");
}

async function reenableThroughUi(page: Page, email: string) {
  await page.goto("/admin/customers");
  const button = page.getByRole("button", { name: `Re-enable ${email}`, exact: true });
  await hydrated(button);
  await button.click();
  await expect.poll(() => statusOf(email)).toBe("ACTIVE");
}

/** A fresh visitor tries to sign in with the right password and reports what the page said. */
async function trySignIn(browser: Browser, email: string, password = PASSWORD, path: "/login" | "/admin/login" = "/login"): Promise<{ ctx: BrowserContext; page: Page; alert: string }> {
  const ctx = await newContext(browser);
  const page = await ctx.newPage();
  if (path === "/login") await signIn(page, email, password);
  else {
    await page.goto(path);
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: /Sign in/ }).click();
  }
  const alert = page.getByRole("alert").filter({ hasText: /\S/ });
  await expect(alert.first()).toBeVisible();
  return { ctx, page, alert: (await alert.first().textContent()) ?? "" };
}

test.describe("disabling a customer", () => {
  test("ends their sessions at once, blocks sign-in with the right password, and re-enabling restores it", async ({ browser }) => {
    const admin = await roleContext(browser, "ADMIN");
    const customer = await roleContext(browser, "CUSTOMER");
    await customer.page.goto("/account");
    await expect(customer.page).toHaveURL(/\/account/);
    expect(await sessionsOf(customer.email)).toBeGreaterThan(0);
    const cookie = (await customer.ctx.cookies()).find((c) => c.name.includes("session_token"))!;
    const copied = `${cookie.name}=${cookie.value}`;

    // A real profile-save request built by the browser, captured before the account is disabled.
    const before = (await testDb().user.findUniqueOrThrow({ where: { email: customer.email } })).name;
    await customer.page.getByLabel("Full name", { exact: true }).first().fill("Changed After Disable");
    const savedProfile = await captureAction(customer.page, async () => { await customer.page.getByRole("button", { name: "Save profile" }).click(); }, "Changed After Disable");

    await disableThroughUi(admin.page, customer.email, "chargeback abuse");

    // 1. Immediate revocation: no session rows, and the old cookie authenticates nothing.
    expect(await sessionsOf(customer.email)).toBe(0);
    // From a separate context: the server answers an invalid cookie by clearing it, and that must not touch the admin's jar.
    const attacker = await newContext(browser);
    expect(await (await attacker.request.get("/api/auth/get-session", { headers: { cookie: copied } })).json(), "copied cookie must not authenticate").toBeNull();
    await attacker.close();
    // 2. The customer's open browser is signed out on its next request.
    await customer.page.goto("/account");
    await expect(customer.page).toHaveURL(/\/login/);
    // 3. A replayed authenticated Server Action changes nothing.
    await replay(customer.ctx, savedProfile);
    expect((await testDb().user.findUniqueOrThrow({ where: { email: customer.email } })).name).toBe(before);
    // 4. Correct password is refused, and no session is created.
    const refused = await trySignIn(browser, customer.email);
    expect(refused.alert).toMatch(/disabled/i);
    expect(await sessionsOf(customer.email)).toBe(0);
    await refused.page.goto("/account");
    await expect(refused.page).toHaveURL(/\/login/);
    // 5. Wrong password and unknown email still give the one generic message: the refusal reveals nothing without the password.
    const wrong = await trySignIn(browser, customer.email, "not the password at all");
    expect(wrong.alert).toMatch(/Email or password is incorrect/);
    const unknown = await trySignIn(browser, `nobody-${Date.now()}@aporia-test.example`);
    expect(unknown.alert).toMatch(/Email or password is incorrect/);
    // 6. The audit trail names the actor, the target and the note; nothing else.
    const audit = await testDb().auditLog.findFirstOrThrow({ where: { action: "user.disable", entityId: (await testDb().user.findUniqueOrThrow({ where: { email: customer.email } })).id } });
    expect(audit.actorEmail).toBe(admin.email);
    expect(audit.detail).toMatchObject({ role: "CUSTOMER", from: "ACTIVE", to: "DISABLED", reason: "chargeback abuse" });
    expect(JSON.stringify(audit.detail)).not.toMatch(/password|token|cookie/i);

    // 7. Re-enabling restores sign-in (and only sign-in: sessions are not resurrected).
    await reenableThroughUi(admin.page, customer.email);
    expect(await sessionsOf(customer.email)).toBe(0);
    const ok = await newContext(browser);
    const page = await ok.newPage();
    await signIn(page, customer.email);
    await expect(page).toHaveURL(/\/account/);
    expect(await testDb().auditLog.count({ where: { action: "user.enable", entityId: audit.entityId } })).toBe(1);
    for (const c of [admin.ctx, customer.ctx, refused.ctx, wrong.ctx, unknown.ctx, ok]) await c.close();
  });
});

test.describe("enforcement does not depend on the session having been deleted", () => {
  test("a DISABLED status is refused on the next request even if a session row is still there, and the leftover session is removed", async ({ browser }) => {
    const c = await roleContext(browser, "CUSTOMER");
    await c.page.goto("/account");
    await expect(c.page).toHaveURL(/\/account/);
    // Simulates the instant in which a session is created just as an account is disabled: flag set, session deliberately left behind.
    await testDb().user.update({ where: { email: c.email }, data: { status: "DISABLED", disabledAt: new Date() } });
    expect(await sessionsOf(c.email)).toBeGreaterThan(0);
    await c.page.goto("/account");
    await expect(c.page).toHaveURL(/\/login/);
    await c.page.goto("/checkout");
    await expect(c.page).toHaveURL(/\/login/);
    await expect.poll(() => sessionsOf(c.email), { message: "the leftover session is removed by the refused request" }).toBe(0);
    await c.ctx.close();
  });
});

test.describe("disabling staff and administrators", () => {
  test("a disabled staff member loses the admin area and cannot sign in again", async ({ browser }) => {
    const admin = await roleContext(browser, "ADMIN");
    const staff = await roleContext(browser, "STAFF");
    await staff.page.goto("/admin");
    await expect(staff.page).toHaveURL(/\/admin(\/)?$/);
    await disableThroughUi(admin.page, staff.email);
    await staff.page.goto("/admin");
    await expect(staff.page).toHaveURL(/\/admin\/login/);
    expect(await sessionsOf(staff.email)).toBe(0);
    const refused = await trySignIn(browser, staff.email, PASSWORD, "/admin/login");
    expect(refused.alert).toMatch(/disabled/i);
    await expect(refused.page).toHaveURL(/\/admin\/login/);
    for (const c of [admin.ctx, staff.ctx, refused.ctx]) await c.close();
  });

  test("a disabled administrator loses every admin permission, and another administrator can restore them", async ({ browser }) => {
    const a = await roleContext(browser, "ADMIN");
    const b = await roleContext(browser, "ADMIN");
    await b.page.goto("/admin/customers");
    await expect(b.page.getByRole("heading", { name: "Customers" })).toBeVisible();
    await disableThroughUi(a.page, b.email);
    await b.page.goto("/admin/customers");
    await expect(b.page).toHaveURL(/\/admin\/login/);
    const refused = await trySignIn(browser, b.email, PASSWORD, "/admin/login");
    expect(refused.alert).toMatch(/disabled/i);
    await reenableThroughUi(a.page, b.email);
    const back = await newContext(browser);
    const page = await back.newPage();
    await page.goto("/admin/login");
    await page.getByLabel("Email", { exact: true }).fill(b.email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: /Sign in/ }).click();
    await expect(page).toHaveURL(/\/admin(\/)?$/);
    for (const c of [a.ctx, b.ctx, refused.ctx, back]) await c.close();
  });
});

test.describe("authorization of the disable action itself", () => {
  test("customers and staff cannot run it, even with a genuine captured request; an administrator can; nobody can disable themselves", async ({ browser }) => {
    const admin = await roleContext(browser, "ADMIN");
    const staff = await roleContext(browser, "STAFF");
    const customer = await roleContext(browser, "CUSTOMER");
    const victim = await roleContext(browser, "CUSTOMER");

    await admin.page.goto("/admin/customers");
    const trigger = admin.page.getByRole("button", { name: `Disable ${victim.email}`, exact: true });
    await hydrated(trigger);
    await trigger.click();
    const captured = await captureAction(admin.page, async () => { await admin.page.getByRole("button", { name: "Disable account", exact: true }).click(); }, (await testDb().user.findUniqueOrThrow({ where: { email: victim.email } })).id);

    await replay(customer.ctx, captured);
    expect(await statusOf(victim.email), "a customer must not be able to disable anyone").toBe("ACTIVE");
    await replay(staff.ctx, captured);
    expect(await statusOf(victim.email), "staff must not be able to disable anyone").toBe("ACTIVE");
    await replay(await newContext(browser), captured);
    expect(await statusOf(victim.email), "an anonymous caller must not be able to disable anyone").toBe("ACTIVE");
    await replay(admin.ctx, captured);
    expect(await statusOf(victim.email), "same-origin administrator control").toBe("DISABLED");

    // No button is offered for one's own account, and the server refuses it anyway (see tests/db/account-status.spec.ts).
    await admin.page.goto("/admin/customers");
    await expect(admin.page.getByRole("button", { name: `Disable ${admin.email}`, exact: true })).toHaveCount(0);
    for (const c of [admin.ctx, staff.ctx, customer.ctx, victim.ctx]) await c.close();
  });
});
