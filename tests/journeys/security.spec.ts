import { expect, test, type Page } from "@playwright/test";

import { fillProduct } from "../helpers/admin-ui";
import { PASSWORD, captureAction, newContext, replay, roleContext, tamper } from "../helpers/auth";
import { cleanupTestData, testDb, testSku, uniqueEmail } from "../helpers/db";
import { hydrated } from "../helpers/ui";

test.afterAll(() => cleanupTestData());

test.describe("transport and browser hardening", () => {
  test("security headers are set on pages, redirects and API responses; the framework is not advertised", async ({ request }) => {
    for (const path of ["/", "/shop", "/api/health/catalogue", "/login"]) {
      const res = await request.get(path);
      const h = res.headers();
      expect(h["x-content-type-options"], path).toBe("nosniff");
      expect(h["x-frame-options"], path).toBe("DENY");
      expect(h["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
      expect(h["permissions-policy"], path).toContain("camera=()");
      expect(h["cross-origin-opener-policy"], path).toBe("same-origin");
      expect(h["x-powered-by"], path).toBeUndefined();
      const csp = h["content-security-policy"];
      expect(csp, path).toContain("frame-ancestors 'none'");
      expect(csp, path).toContain("object-src 'none'");
      expect(csp, path).toContain("default-src 'self'");
      expect(csp, path).not.toContain("'unsafe-eval'");
    }
    const redirect = await request.get("/account", { maxRedirects: 0 });
    expect([302, 307, 308]).toContain(redirect.status());
    expect(redirect.headers()["x-content-type-options"]).toBe("nosniff");
    expect(redirect.headers()["cache-control"]).toContain("no-store"); // protected routes are never cached
  });

  test("the Content-Security-Policy does not break any page (storefront, account, checkout, admin)", async ({ browser }) => {
    test.setTimeout(120_000);
    const violations: string[] = [];
    const watch = async (page: Page) => {
      await page.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (e) => ((window as unknown as { __csp: string[] }).__csp ??= []).push(`${e.violatedDirective} ${e.blockedURI}`));
      });
      page.on("console", (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text()); });
    };
    const visit = async (page: Page, paths: string[]) => {
      for (const p of paths) {
        await page.goto(p);
        await page.waitForTimeout(400);
        const seen = await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []);
        violations.push(...seen.map((v) => `${p}: ${v}`));
      }
    };
    const anon = await newContext(browser);
    const ap = await anon.newPage();
    await watch(ap);
    await visit(ap, ["/", "/shop", "/products/open-back-studio-headphones", "/collections/audio", "/cart", "/wishlist", "/gadget-match", "/login", "/register", "/privacy"]);
    const admin = await roleContext(browser, "ADMIN");
    await watch(admin.page);
    await visit(admin.page, ["/account", "/account/addresses", "/checkout", "/admin", "/admin/products", "/admin/products/new", "/admin/categories", "/admin/orders", "/admin/customers"]);
    expect(violations).toEqual([]);
    await anon.close(); await admin.ctx.close();
  });
});

test.describe("injection and abuse inputs", () => {
  test("markup in names is displayed as text everywhere and never executes", async ({ browser }) => {
    test.setTimeout(120_000);
    const payload = '<img src=x onerror="window.__xss=1"> Gadget';
    const admin = await roleContext(browser, "ADMIN");
    const sku = testSku();
    const slug = `tst-${sku.toLowerCase()}`;
    await admin.page.goto("/admin/products/new");
    await fillProduct(admin.page, { name: payload, slug, sku, price: "999", stock: "3" });
    await admin.page.getByRole("button", { name: "Create draft" }).click();
    await expect(admin.page).toHaveURL(/\/edit/);
    await hydrated(admin.page.getByRole("button", { name: "Publish" }));
    await admin.page.getByRole("button", { name: "Publish" }).click();
    await expect(admin.page.getByText("Published to the storefront")).toBeVisible();

    // A customer whose own name is a payload.
    const cust = await newContext(browser);
    const email = uniqueEmail("xss");
    const signup = await cust.request.post("/api/auth/sign-up/email", { data: { name: '<script>window.__xss=1</script>', email, password: PASSWORD, acceptPrivacy: true } });
    expect(signup.status()).toBeLessThan(500);

    const pages: [Page, string][] = [[admin.page, "/admin/products"], [admin.page, "/admin/customers"], [admin.page, `/admin/products?q=${encodeURIComponent(payload)}`]];
    const anon = await cust.newPage();
    await expect.poll(async () => (await anon.request.get(`/products/${slug}`)).status()).toBe(200);
    pages.push([anon, `/products/${slug}`], [anon, "/shop"], [anon, `/search?q=${encodeURIComponent(payload)}`], [anon, `/search?q=${encodeURIComponent("Gadget")}`]);
    for (const [page, path] of pages) {
      await page.goto(path);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss), path).toBeUndefined();
      expect(await page.locator('img[src="x"]').count(), path).toBe(0);
    }
    await anon.goto(`/products/${slug}`);
    await expect(anon.getByRole("heading", { level: 1 })).toHaveText(payload); // shown literally, as text
    await Promise.all([admin.ctx.close(), cust.close()]);
  });

  test("SQL-injection-style input is inert: searches, filters and sign-in return normal responses and the data is intact", async ({ browser }) => {
    // Parallel workers create and remove their own TST- products; only the real catalogue must stay untouched.
    const realProducts = () => testDb().product.count({ where: { NOT: { sku: { startsWith: "TST-" } } } });
    const before = await realProducts();
    const evil = ["' OR 1=1; DROP TABLE products;--", '" OR ""="', "'; DELETE FROM users; --", "%' UNION SELECT password FROM accounts --", "\\u0000", "{{7*7}}"];
    const anon = await newContext(browser);
    for (const q of evil) {
      for (const path of [`/search?q=${encodeURIComponent(q)}`, `/shop?category=${encodeURIComponent(q)}&sort=${encodeURIComponent(q)}`, `/collections/${encodeURIComponent(q)}`]) {
        const res = await anon.request.get(path);
        expect([200, 404], `${path}`).toContain(res.status());
        expect(await res.text()).not.toMatch(/syntax error|pg_|prisma|stack trace/i);
      }
      const login = await anon.request.post("/api/auth/sign-in/email", { data: { email: q, password: q } });
      expect([400, 401, 403, 422, 429], "sign-in").toContain(login.status());
    }
    const admin = await roleContext(browser, "ADMIN");
    for (const q of evil) {
      for (const path of [`/admin/products?q=${encodeURIComponent(q)}&status=${encodeURIComponent(q)}`, `/admin/orders?q=${encodeURIComponent(q)}&status=${encodeURIComponent(q)}`]) {
        expect((await admin.page.goto(path))?.status(), path).toBe(200);
      }
    }
    expect(await realProducts()).toBe(before);
    expect(await testDb().user.count()).toBeGreaterThan(0);
    await anon.close(); await admin.ctx.close();
  });

  test("oversized and malformed input is rejected cleanly (no 5xx, nothing stored)", async ({ browser }) => {
    const ctx = await newContext(browser);
    const email = uniqueEmail("big");
    const big = await ctx.request.post("/api/auth/sign-up/email", { data: { name: "A".repeat(600_000), email, password: PASSWORD, acceptPrivacy: true } });
    expect(big.status()).toBeLessThan(500);
    const huge = await ctx.request.post("/api/auth/sign-up/email", { data: { name: "A".repeat(6_000_000), email, password: PASSWORD, acceptPrivacy: true } });
    expect(huge.status()).toBeLessThan(500);
    const bad = await ctx.request.post("/api/auth/sign-in/email", { data: "not json at all", headers: { "content-type": "application/json" } });
    expect(bad.status()).toBeLessThan(500);
    const wrongType = await ctx.request.post("/api/auth/sign-in/email", { data: { email: { $ne: null }, password: ["x"] } });
    expect(wrongType.status()).toBeLessThan(500);
    expect(await testDb().user.count({ where: { email } })).toBeLessThanOrEqual(1);
    const stored = await testDb().user.findUnique({ where: { email } });
    expect((stored?.name.length ?? 0) <= 600_000).toBe(true);

    // A 900 KB description through the admin form is refused by validation, not stored.
    const admin = await roleContext(browser, "ADMIN");
    const sku = testSku();
    await admin.page.goto("/admin/products/new");
    await fillProduct(admin.page, { name: "Oversized", slug: `tst-${sku.toLowerCase()}`, sku, price: "100" });
    const captured = await captureAction(admin.page, async () => { await admin.page.getByRole("button", { name: "Create draft" }).click(); }, "Oversized");
    const body = tamper(captured, "This product exists only while the automated tests run.", "x".repeat(900_000));
    const res = await replay(admin.ctx, body);
    expect(res.status).toBeLessThan(500);
    expect(await testDb().product.count({ where: { sku } })).toBe(0);
    await ctx.close(); await admin.ctx.close();
  });

  test("sign-up, password-reset and verification requests are rate limited per client", async ({ browser }) => {
    const ctx = await newContext(browser);
    const signups: number[] = [];
    for (let i = 0; i < 8; i++) signups.push((await ctx.request.post("/api/auth/sign-up/email", { data: { name: "R", email: uniqueEmail("rl"), password: PASSWORD, acceptPrivacy: true } })).status());
    expect(signups).toContain(429);
    const ctx2 = await newContext(browser);
    const resets: number[] = [];
    for (let i = 0; i < 6; i++) resets.push((await ctx2.request.post("/api/auth/request-password-reset", { data: { email: uniqueEmail("nobody"), redirectTo: "/reset-password" } })).status());
    expect(resets).toContain(429);
    await ctx.close(); await ctx2.close();
  });
});

test.describe("cross-site request forgery and unauthenticated access", () => {
  test("requests from another origin are refused, for the auth API and for Server Actions", async ({ browser }) => {
    const ctx = await newContext(browser);
    const evil = { origin: "https://evil.example", referer: "https://evil.example/attack" };
    const res = await ctx.request.post("/api/auth/sign-in/email", { data: { email: uniqueEmail("csrf"), password: PASSWORD }, headers: evil });
    expect(res.status()).toBe(403);
    // Sign-out of a real session from a foreign origin must not end it (forced-logout CSRF).
    const victim = await roleContext(browser, "CUSTOMER");
    const forced = await victim.ctx.request.post("/api/auth/sign-out", { data: {}, headers: evil });
    expect(forced.status()).toBe(403);
    expect(await (await victim.ctx.request.get("/api/auth/get-session")).json(), "session must survive").not.toBeNull();
    await victim.ctx.close();

    // Server Action: the same request succeeds from the app's own origin but is blocked from a foreign one.
    const admin = await roleContext(browser, "ADMIN");
    const sku = testSku();
    await admin.page.goto("/admin/products/new");
    await fillProduct(admin.page, { name: "CSRF target", slug: `tst-${sku.toLowerCase()}`, sku, price: "100", stock: "10" });
    await admin.page.getByRole("button", { name: "Create draft" }).click();
    await expect(admin.page).toHaveURL(/\/edit/);
    const product = await testDb().product.findUniqueOrThrow({ where: { sku } });
    await admin.page.getByLabel("Add or remove units").fill("5");
    const captured = await captureAction(admin.page, async () => { await admin.page.getByRole("button", { name: "Apply change" }).click(); }, product.id);
    await replay(admin.ctx, { ...captured, headers: { ...captured.headers, ...evil } });
    expect((await testDb().inventoryItem.findUniqueOrThrow({ where: { productId: product.id } })).quantity, "cross-origin action must not run").toBe(10);
    await replay(admin.ctx, captured);
    expect((await testDb().inventoryItem.findUniqueOrThrow({ where: { productId: product.id } })).quantity, "same-origin control").toBe(15);
    await ctx.close(); await admin.ctx.close();
  });

  test("anonymous callers get nothing from the auth API and no secrets from any public endpoint", async ({ browser }) => {
    const ctx = await newContext(browser);
    expect(await (await ctx.request.get("/api/auth/get-session")).json()).toBeNull();
    const sessions = await ctx.request.get("/api/auth/list-sessions");
    expect([401, 403]).toContain(sessions.status());
    for (const path of ["/api/health/catalogue", "/api/auth/get-session", "/api/auth/ok", "/robots.txt"]) {
      const text = await (await ctx.request.get(path)).text();
      expect(text, path).not.toMatch(/postgres(ql)?:\/\/|neon\.tech|BETTER_AUTH_SECRET|DATABASE_URL|re_[A-Za-z0-9]{20,}|\$scrypt|password"?\s*:/i);
    }
    for (const path of ["/.env", "/.env.local", "/.git/config", "/prisma/schema.prisma", "/package.json", "/.data/outbox"]) {
      expect([404, 403], path).toContain((await ctx.request.get(path)).status());
    }
    await ctx.close();
  });
});
