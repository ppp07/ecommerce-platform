import { expect, test, type Page } from "@playwright/test";

import { captureAction, newContext, replay, roleContext, signIn, PASSWORD, register } from "../helpers/auth";
import { cleanupTestData, testDb, testSku, uniqueEmail } from "../helpers/db";

test.afterAll(() => cleanupTestData());

const qty = async (id: string) => (await testDb().inventoryItem.findUniqueOrThrow({ where: { productId: id } })).quantity;
const IMAGE = "/products/10000-mah-slim-power-bank-a.png | Slim power bank, front view";

async function fillProduct(page: Page, v: { name: string; slug: string; sku: string; price: string; compareAt?: string; images?: string; highlights?: string; stock?: string; brand?: string }) {
  await page.getByLabel("Name", { exact: true }).fill(v.name);
  await page.getByLabel("Slug", { exact: true }).fill(v.slug);
  await page.getByLabel("SKU", { exact: true }).fill(v.sku);
  await page.getByLabel("Brand", { exact: true }).fill(v.brand ?? "Testbrand");
  await page.getByLabel("Price (₹)", { exact: true }).fill(v.price);
  if (v.compareAt) await page.getByLabel("Compare-at price (₹)", { exact: true }).fill(v.compareAt);
  await page.getByLabel("Tagline", { exact: true }).fill("A product made by the end-to-end tests");
  await page.getByLabel("Description", { exact: true }).fill("This product exists only while the automated tests run.");
  await page.getByLabel("Highlights", { exact: true }).fill(v.highlights ?? "First\nSecond");
  await page.getByLabel("Specifications", { exact: true }).fill("Weight: 200 g\nColour: Black");
  await page.getByLabel("Image paths and alt text", { exact: true }).fill(v.images ?? IMAGE);
  const stock = page.getByLabel("Opening stock", { exact: true });
  if (await stock.count()) await stock.fill(v.stock ?? "5");
}

test.describe("who can reach the admin", () => {
  test("customers get a 404 on every admin page; the admin sign-in rejects and signs out a customer", async ({ browser }) => {
    const { ctx, page, email } = await roleContext(browser, "CUSTOMER");
    for (const path of ["/admin", "/admin/products", "/admin/products/new", "/admin/categories", "/admin/customers", "/admin/orders"]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
    }
    await ctx.clearCookies();
    await page.goto("/admin/login");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.locator("p[role=alert]")).toBeVisible();
    expect((await ctx.cookies()).some((c) => c.name.includes("session_token") && c.value)).toBe(false);
    await ctx.close();
  });

  test("staff sign in at /admin/login and see only what their role allows; admin sees everything", async ({ browser }) => {
    const staff = await roleContext(browser, "STAFF");
    await staff.ctx.clearCookies();
    await signIn(staff.page, staff.email).catch(() => {});
    await staff.page.goto("/admin/login");
    await staff.page.getByLabel("Email", { exact: true }).fill(staff.email);
    await staff.page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await staff.page.getByRole("button", { name: /sign in/i }).click();
    await expect(staff.page).toHaveURL(/\/admin$/);
    await expect(staff.page.getByRole("heading", { name: "Overview" })).toBeVisible();
    await expect(staff.page.getByText("Recent admin activity")).toHaveCount(0); // audit:read is admin-only
    expect((await staff.page.goto("/admin/products/new"))?.status()).toBe(404);
    expect((await staff.page.goto("/admin/customers"))?.status()).toBe(404);
    await staff.page.goto("/admin/categories");
    await expect(staff.page.getByRole("heading", { name: "New category" })).toHaveCount(0);
    await staff.ctx.close();

    const admin = await roleContext(browser, "ADMIN");
    await admin.page.goto("/admin");
    await expect(admin.page.getByText("Recent admin activity")).toBeVisible();
    expect((await admin.page.goto("/admin/customers"))?.status()).toBe(200);
    await admin.ctx.close();
  });
});

test.describe("catalogue management", () => {
  test("create a draft, validate it, publish, see it on the storefront, unpublish, archive and restore", async ({ browser }) => {
    const { ctx, page } = await roleContext(browser, "ADMIN");
    const sku = testSku();
    const slug = `tst-${sku.toLowerCase()}`;
    const name = `Test Widget ${sku}`;

    await page.goto("/admin/products/new");
    await fillProduct(page, { name, slug, sku, price: "4,999.50", compareAt: "5999" });
    await page.getByRole("button", { name: "Create draft" }).click();
    await expect(page).toHaveURL(/\/admin\/products\/prod_[0-9a-f]+\/edit/);

    const row = await testDb().product.findUniqueOrThrow({ where: { sku }, include: { inventory: true, images: true, specs: true } });
    expect(row.status).toBe("DRAFT");
    expect(row.pricePaise).toBe(499950); // integer paise, no float drift
    expect(row.compareAtPaise).toBe(599900);
    expect(row.inventory?.quantity).toBe(5);
    expect(row.images).toHaveLength(1);
    expect(row.specs).toHaveLength(2);

    // A draft is invisible to customers.
    expect((await page.request.get(`/products/${slug}`)).status()).toBe(404);
    expect(await (await page.request.get("/api/health/catalogue")).text()).not.toContain(slug);

    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Published to the storefront" })).toBeVisible();
    const anon = await newContext(browser);
    await expect.poll(async () => (await anon.request.get(`/products/${slug}`)).status()).toBe(200);
    const html = await (await anon.request.get(`/products/${slug}`)).text();
    expect(html).toContain(name);
    expect(html).toContain("4,999.50");

    // Edit the price: storefront reflects it.
    await page.getByLabel("Price (₹)", { exact: true }).fill("4500");
    await page.getByRole("button", { name: "Save product" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Product saved" })).toBeVisible();
    await expect.poll(async () => (await (await anon.request.get(`/products/${slug}`)).text()).includes("4,500")).toBe(true);

    await page.getByRole("button", { name: "Unpublish" }).click();
    await expect(page.getByText("Moved back to draft")).toBeVisible();
    await expect.poll(async () => (await anon.request.get(`/products/${slug}`)).status()).toBe(404);

    await page.getByRole("button", { name: "Archive" }).click();
    await page.getByRole("button", { name: "Archive product" }).click();
    await expect(page.getByText("Archived. It is hidden")).toBeVisible();
    expect((await testDb().product.findUniqueOrThrow({ where: { sku } })).status).toBe("ARCHIVED");
    await page.getByRole("button", { name: "Restore and publish" }).click();
    await expect.poll(async () => (await anon.request.get(`/products/${slug}`)).status()).toBe(200);

    const audit = await testDb().auditLog.findMany({ where: { entityId: row.id }, orderBy: { createdAt: "asc" } });
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(["product.create", "product.published", "product.update", "product.draft", "product.archived"]));
    expect(audit.every((a) => a.actorEmail?.endsWith("@aporia-test.example"))).toBe(true);
    await anon.close(); await ctx.close();
  });

  test("invalid prices, quantities and data are rejected on the server and nothing is saved", async ({ browser }) => {
    const { ctx, page } = await roleContext(browser, "ADMIN");
    const base = testSku();
    const bad: [string, Partial<Parameters<typeof fillProduct>[1]>, RegExp][] = [
      ["zero price", { price: "0" }, /greater than ₹0/],
      ["negative price", { price: "-5" }, /rupee amount/],
      ["text price", { price: "abc" }, /rupee amount/],
      ["three decimals", { price: "10.999" }, /rupee amount/],
      ["absurd price", { price: "99999999" }, /limit/],
      ["compare-at below price", { price: "1000", compareAt: "900" }, /higher than the price/],
      ["uppercase slug", { slug: "Bad Slug" }, /Slug/],
      ["path traversal image", { images: "/products/../../etc/passwd.png | alt text" }, /Image path/],
      ["external image", { images: "https://evil.example/x.png | alt text" }, /Image path/],
      ["image without alt", { images: "/products/a.png" }, /alt text/],
      ["too many highlights", { highlights: "a\nb\nc\nd" }, /1 to 3|1–3/],
      ["negative stock", { stock: "-4" }, /./],
    ];
    for (const [label, over, message] of bad) {
      await page.goto("/admin/products/new");
      const sku = `${base}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      await fillProduct(page, { name: `Bad ${label}`, slug: `tst-bad-${Math.random().toString(36).slice(2, 8)}`, sku, price: "1000", ...over });
      // Bypass the browser's own min/pattern checks so the SERVER is what rejects.
      await page.evaluate(() => document.querySelector("form")?.setAttribute("novalidate", ""));
      await page.getByRole("button", { name: "Create draft" }).click();
      await expect(page.getByText(message).first(), label).toBeVisible();
      expect(await testDb().product.count({ where: { sku } }), label).toBe(0);
    }

    // Duplicate SKU is reported against the field.
    const existing = testSku();
    await page.goto("/admin/products/new");
    await fillProduct(page, { name: "First", slug: `tst-${existing.toLowerCase()}`, sku: existing, price: "100" });
    await page.getByRole("button", { name: "Create draft" }).click();
    await expect(page).toHaveURL(/\/edit/);
    await page.goto("/admin/products/new");
    await fillProduct(page, { name: "Second", slug: `tst-dup-${Math.random().toString(36).slice(2, 7)}`, sku: existing, price: "100" });
    await page.getByRole("button", { name: "Create draft" }).click();
    await expect(page.getByText("That sku is already in use.").first()).toBeVisible();
    await ctx.close();
  });

  test("publishing needs an image; categories validate and keep slugs unique", async ({ browser }) => {
    const { ctx, page } = await roleContext(browser, "ADMIN");
    const sku = testSku();
    await page.goto("/admin/products/new");
    await fillProduct(page, { name: "No image", slug: `tst-${sku.toLowerCase()}`, sku, price: "100", images: "" });
    await page.getByRole("button", { name: "Create draft" }).click();
    await expect(page).toHaveURL(/\/edit/);
    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.locator("p[role=alert]").filter({ hasText: "at least one image" })).toBeVisible();
    expect((await testDb().product.findUniqueOrThrow({ where: { sku } })).status).toBe("DRAFT");

    const slug = `tst-${process.pid}-cat`;
    await page.goto("/admin/categories");
    const create = async (s: string) => {
      await page.getByLabel("Name", { exact: true }).fill("Test Category");
      await page.getByLabel("Slug", { exact: true }).fill(s);
      await page.getByLabel("Description", { exact: true }).fill("A category made by the tests.");
      await page.getByRole("button", { name: "Save category" }).click();
    };
    await create("Not A Slug!");
    await expect(page.getByText(/Slug: lowercase/)).toBeVisible();
    await page.goto("/admin/categories");
    await create(slug);
    await expect(page.getByRole("status").filter({ hasText: "Category saved" })).toBeVisible();
    await page.goto("/admin/categories");
    await create(slug);
    await expect(page.getByText("That slug is already in use.").first()).toBeVisible();
    expect(await testDb().category.count({ where: { slug } })).toBe(1);
    await ctx.close();
  });
});

test.describe("inventory", () => {
  async function stockedProduct(browser: Parameters<typeof roleContext>[0], stock: string) {
    const admin = await roleContext(browser, "ADMIN");
    const sku = testSku();
    await admin.page.goto("/admin/products/new");
    await fillProduct(admin.page, { name: `Stock ${sku}`, slug: `tst-${sku.toLowerCase()}`, sku, price: "100", stock });
    await admin.page.getByRole("button", { name: "Create draft" }).click();
    await expect(admin.page).toHaveURL(/\/edit/);
    const product = await testDb().product.findUniqueOrThrow({ where: { sku } });
    return { ...admin, product };
  }

  test("set and adjust stock; negatives, non-integers and stale edits are refused; movements are recorded", async ({ browser }) => {
    const { ctx, page, product } = await stockedProduct(browser, "5");
    await page.getByLabel("Add or remove units").fill("-99");
    await page.getByRole("button", { name: "Apply change" }).click();
    await expect(page.getByText("Not enough stock to remove")).toBeVisible();
    expect(await qty(product.id)).toBe(5);

    await page.getByLabel("Add or remove units").fill("2.5");
    await page.evaluate(() => document.querySelectorAll("form").forEach((f) => f.setAttribute("novalidate", "")));
    await page.getByRole("button", { name: "Apply change" }).click();
    await expect(page.getByText("Enter a whole number.").first()).toBeVisible();

    await page.getByLabel("Add or remove units").fill("7");
    await page.getByRole("button", { name: "Apply change" }).click();
    await expect(page.getByText("Stock is now 12.")).toBeVisible();

    await page.getByLabel("Set stock to").fill("-1");
    await page.evaluate(() => document.querySelectorAll("form").forEach((f) => f.setAttribute("novalidate", "")));
    await page.getByRole("button", { name: "Set stock" }).click();
    await expect(page.getByText("Stock cannot be negative.").first()).toBeVisible();
    expect(await qty(product.id)).toBe(12);

    // Someone else changes stock while this admin is looking at the old number.
    await testDb().inventoryItem.update({ where: { productId: product.id }, data: { quantity: 20 } });
    await page.getByLabel("Set stock to").fill("30");
    await page.getByRole("button", { name: "Set stock" }).click();
    await expect(page.getByText(/Stock changed while you were editing \(now 20\)/)).toBeVisible();
    expect(await qty(product.id)).toBe(20);

    const moves = await testDb().inventoryMovement.findMany({ where: { productId: product.id }, orderBy: { createdAt: "asc" } });
    expect(moves.map((m) => [m.delta, m.quantityAfter])).toEqual([[5, 5], [7, 12]]);
    await ctx.close();
  });

  test("concurrent adjustments never oversell or drive stock below zero", async ({ browser }) => {
    const { ctx, page, product } = await stockedProduct(browser, "5");
    await page.getByLabel("Add or remove units").fill("-1");
    await page.getByRole("button", { name: "Apply change" }).click();
    await expect(page.getByText("Stock is now 4.")).toBeVisible();
    // Capture the real "remove 1 unit" request, then fire 12 copies at once: only 4 units remain to take.
    await page.getByLabel("Add or remove units").fill("-1"); // React resets the form after a successful action
    const captured = await captureAction(page, async () => { await page.getByRole("button", { name: "Apply change" }).click(); });
    const results = await Promise.all(Array.from({ length: 12 }, () => replay(ctx, captured)));
    expect(results.every((r) => r.status < 500)).toBe(true);
    expect(await qty(product.id)).toBe(0); // 5 successes in total (1 + 4); every later one was refused
    expect(await testDb().inventoryMovement.count({ where: { productId: product.id, reason: "ADMIN_ADJUST" } })).toBe(5);
    await ctx.close();
  });
});

test.describe("forged requests from unauthorized users change nothing", () => {
  test("a customer, an anonymous visitor and a staff member cannot replay admin Server Actions", async ({ browser }) => {
    const admin = await roleContext(browser, "ADMIN");
    const sku = testSku();
    await admin.page.goto("/admin/products/new");
    await fillProduct(admin.page, { name: `Forge ${sku}`, slug: `tst-${sku.toLowerCase()}`, sku: `${sku}-NEW`, price: "100", stock: "10" });
    const forgedCreate = await captureAction(admin.page, async () => { await admin.page.getByRole("button", { name: "Create draft" }).click(); });

    // A real product to attack, created normally.
    await admin.page.goto("/admin/products/new");
    await fillProduct(admin.page, { name: `Target ${sku}`, slug: `tst-t-${sku.toLowerCase()}`, sku, price: "100", stock: "10" });
    await admin.page.getByRole("button", { name: "Create draft" }).click();
    await expect(admin.page).toHaveURL(/\/edit/);
    const product = await testDb().product.findUniqueOrThrow({ where: { sku } });
    await admin.page.getByLabel("Set stock to").fill("999");
    const forgedStock = await captureAction(admin.page, async () => { await admin.page.getByRole("button", { name: "Set stock" }).click(); });
    const stock = () => qty(product.id);
    const created = () => testDb().product.count({ where: { sku: `${sku}-NEW` } });

    const customer = await roleContext(browser, "CUSTOMER");
    const anonymous = await newContext(browser);
    const staff = await roleContext(browser, "STAFF");

    for (const [who, ctx] of [["customer", customer.ctx], ["anonymous", anonymous]] as const) {
      await replay(ctx, forgedStock);
      expect(await stock(), `${who} must not change stock`).toBe(10);
      await replay(ctx, forgedCreate);
      expect(await created(), `${who} must not create products`).toBe(0);
    }
    // Staff may adjust stock (inventory:adjust) but may not create products (product:write). The first also
    // proves the replay helper genuinely executes captured requests, so the denials above are meaningful.
    await replay(staff.ctx, forgedStock);
    expect(await stock(), "staff may set stock").toBe(999);
    await replay(staff.ctx, forgedCreate);
    expect(await created(), "staff must not create products").toBe(0);
    await replay(admin.ctx, forgedCreate);
    expect(await created(), "admin can create (positive control)").toBe(1);

    for (const c of [customer.ctx, anonymous, staff.ctx, admin.ctx]) await c.close();
  });

  test("privilege escalation through the auth API is impossible", async ({ browser }) => {
    const { ctx, page, email } = await roleContext(browser, "CUSTOMER");
    const r = await ctx.request.post("/api/auth/update-user", { data: { role: "ADMIN", name: "Mallory" } });
    expect(r.status()).toBeGreaterThanOrEqual(400);
    expect((await testDb().user.findUniqueOrThrow({ where: { email } })).role).toBe("CUSTOMER");
    await page.goto("/admin");
    expect((await page.goto("/admin"))?.status()).toBe(404);
    void register; void uniqueEmail;
    await ctx.close();
  });
});
