import { expect, test, type Page } from "@playwright/test";

import { fillProduct } from "../helpers/admin-ui";
import { PASSWORD, newContext, register, roleContext, setRole, verifyEmail } from "../helpers/auth";
import { hydrated } from "../helpers/ui";
import { cleanupTestData, testDb, testSku } from "../helpers/db";
import { seedAddress, stockOf } from "../helpers/shop";

test.afterAll(() => cleanupTestData());

/**
 * The header count updates optimistically, before the server has stored the change. A user who
 * waits for the change to stick (or navigates inside the app, which keeps the queue alive) is
 * unaffected, but a hard reload would discard an in-flight write. So before a full page load the
 * tests wait until the database has the row, like a user who sees it saved.
 */
const stored = (email: string, want: { cartUnits?: number; wishlist?: number }) =>
  expect
    .poll(async () => {
      const db = testDb();
      const user = await db.user.findUnique({ where: { email }, select: { id: true } });
      if (!user) return "no user";
      const units = (await db.cartItem.aggregate({ where: { cart: { userId: user.id } }, _sum: { quantity: true } }))._sum.quantity ?? 0;
      const wishlist = await db.wishlistItem.count({ where: { userId: user.id } });
      return `${want.cartUnits === undefined || units === want.cartUnits ? "ok" : `cart=${units}`} ${want.wishlist === undefined || wishlist === want.wishlist ? "ok" : `wishlist=${wishlist}`}`;
    }, { timeout: 20_000, message: "the change was never stored by the server" })
    .toBe("ok ok");

const cartLabel = (page: Page, n: number) => expect(page.getByRole("link", { name: /^Cart, \d+ items?$/ })).toHaveAttribute("aria-label", `Cart, ${n} ${n === 1 ? "item" : "items"}`);

test("customer journey: register, verify, sign in, browse, cart, wishlist, checkout, order history, sign out", async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await newContext(browser);
  const page = await ctx.newPage();
  const NAME = "Open-back studio headphones";

  // Register and verify by email.
  const { email, started } = await register(page, { name: "Journey Customer" });
  await expect(page.getByRole("heading", { name: /verify/i }).first()).toBeVisible();
  await verifyEmail(page, email, started);

  // Sign out, then sign back in through the login form.
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/account/);

  // Browse: shop → product page → add to cart; wishlist from the product page.
  await page.goto("/shop");
  await page.getByRole("link", { name: new RegExp(NAME) }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(NAME);
  await page.getByRole("button", { name: `Add ${NAME} to wishlist` }).first().click();
  await expect(page.getByRole("link", { name: "Wishlist, 1 item" })).toBeVisible();
  const add = page.getByRole("button", { name: `Add ${NAME} to cart` }).first();
  await hydrated(add);
  await add.click();
  await cartLabel(page, 1);
  await stored(email, { cartUnits: 1, wishlist: 1 });

  // Cart page: change quantity, then check out.
  await page.goto("/cart");
  await page.getByRole("button", { name: `Increase quantity of ${NAME}` }).click();
  await cartLabel(page, 2);
  await page.getByRole("link", { name: "Checkout" }).click();
  await expect(page).toHaveURL(/\/checkout/);
  await expect(page.getByText("You have no saved address yet.")).toBeVisible();

  // Add an address through the UI, return and place the test order.
  await page.goto("/account/addresses");
  await page.getByRole("button", { name: "Add an address" }).click();
  await page.getByLabel("Full name", { exact: true }).fill("Journey Customer");
  await page.getByLabel("Mobile number", { exact: true }).fill("98765 43210");
  await page.getByLabel("Address line 1", { exact: true }).fill("12 MG Road, Indiranagar");
  await page.getByLabel("City", { exact: true }).fill("Bengaluru");
  await page.getByLabel("State", { exact: true }).selectOption("Karnataka");
  await page.getByLabel("PIN code", { exact: true }).fill("560038");
  await page.getByRole("button", { name: "Save address" }).click();
  await expect(page.getByText("Default", { exact: true })).toBeVisible();
  await page.goto("/checkout");
  const place = page.getByRole("button", { name: /Place test order/ });
  await hydrated(place);
  await place.click();
  await expect(page).toHaveURL(/\/checkout\/confirmation\//);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("is in");
  await expect(page.getByText("no payment was taken")).toBeVisible();
  await cartLabel(page, 0);

  // Order history and detail, wishlist still saved.
  await page.getByRole("link", { name: "View order" }).click();
  await expect(page.getByText(NAME)).toBeVisible();
  await page.goto("/account/orders");
  await expect(page.getByRole("link", { name: /APO-/ })).toBeVisible();
  await page.goto("/wishlist");
  await expect(page.getByRole("heading", { name: NAME })).toBeVisible();

  // Sign out: protected pages are closed again.
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  for (const path of ["/account", "/account/orders", "/checkout"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/login/);
  }
  await ctx.close();
});

test("admin journey: sign in, dashboard, create and publish a product, set stock, fulfil a customer's order", async ({ browser }) => {
  test.setTimeout(180_000);
  const sku = testSku();
  const slug = `tst-${sku.toLowerCase()}`;
  const name = `Journey Gadget ${sku}`;

  // An admin signs in at the admin login (account promoted in the database, as the bootstrap script would).
  const a = await roleContext(browser, "ADMIN");
  await a.ctx.clearCookies();
  await a.page.goto("/admin/login");
  await a.page.getByLabel("Email", { exact: true }).fill(a.email);
  await a.page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await a.page.getByRole("button", { name: /sign in/i }).click();
  await expect(a.page).toHaveURL(/\/admin$/);
  await expect(a.page.getByRole("heading", { name: "Overview" })).toBeVisible();
  for (const label of ["Published", "Units on hand", "Low stock", "Orders"]) await expect(a.page.getByText(label, { exact: true }).first()).toBeVisible();

  // Product management: create, publish.
  await a.page.getByRole("link", { name: "Products" }).click();
  await a.page.getByRole("link", { name: "New product" }).click();
  await fillProduct(a.page, { name, slug, sku, price: "1499", stock: "5" });
  await a.page.getByRole("button", { name: "Create draft" }).click();
  await expect(a.page).toHaveURL(/\/edit/);
  await hydrated(a.page.getByRole("button", { name: "Publish" }));
  await a.page.getByRole("button", { name: "Publish" }).click();
  await expect(a.page.getByText("Published to the storefront")).toBeVisible();
  const productId = (await testDb().product.findUniqueOrThrow({ where: { sku } })).id;

  // Inventory management: add stock.
  await a.page.getByLabel("Add or remove units").fill("5");
  await a.page.getByRole("button", { name: "Apply change" }).click();
  await expect(a.page.getByText("Stock is now 10.")).toBeVisible();

  // A customer finds it on the storefront and buys 2.
  const c = await roleContext(browser, "CUSTOMER");
  await seedAddress(c.email);
  await expect.poll(async () => (await (await c.page.request.get("/shop")).text()).includes(name)).toBe(true);
  await c.page.goto("/shop");
  const addBtn = c.page.getByRole("button", { name: `Add ${name} to cart` });
  await hydrated(addBtn);
  await addBtn.click();
  await cartLabel(c.page, 1);
  await stored(c.email, { cartUnits: 1 });
  await c.page.goto("/cart");
  await c.page.getByRole("button", { name: `Increase quantity of ${name}` }).click();
  await cartLabel(c.page, 2);
  await c.page.getByRole("link", { name: "Checkout" }).click();
  const place = c.page.getByRole("button", { name: /Place test order/ });
  await hydrated(place);
  await place.click();
  await expect(c.page).toHaveURL(/\/checkout\/confirmation\//);
  expect(await stockOf(productId)).toBe(8);

  // Order management: the admin sees it on the dashboard and fulfils it.
  const order = await testDb().order.findFirstOrThrow({ where: { user: { email: c.email } } });
  await a.page.goto("/admin");
  await expect(a.page.getByRole("link", { name: new RegExp(order.number) })).toBeVisible();
  await a.page.getByRole("link", { name: new RegExp(order.number) }).click();
  for (const [button, status] of [["Start processing", "PROCESSING"], ["Mark shipped", "SHIPPED"], ["Mark delivered", "DELIVERED"]] as const) {
    await hydrated(a.page.getByRole("button", { name: button }));
    await a.page.getByRole("button", { name: button }).click();
    await expect.poll(async () => (await testDb().order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(status);
  }
  await c.page.goto(`/account/orders/${order.id}`);
  await expect(c.page.getByText("delivered").first()).toBeVisible();

  // The inventory ledger and audit trail tell the whole story.
  const moves = await testDb().inventoryMovement.findMany({ where: { productId }, orderBy: { createdAt: "asc" } });
  expect(moves.map((m) => [m.reason, m.delta])).toEqual([["ADMIN_SET", 5], ["ADMIN_ADJUST", 5], ["ORDER", -2]]);
  const audit = await testDb().auditLog.findMany({ where: { actorEmail: a.email } });
  expect(audit.map((x) => x.action)).toEqual(expect.arrayContaining(["product.create", "product.published", "inventory.adjust", "order.processing", "order.shipped", "order.delivered"]));

  // The customer cannot reach any of it.
  for (const path of ["/admin", "/admin/orders", `/admin/orders/${order.id}`, "/admin/products"]) expect((await c.page.goto(path))?.status(), path).toBe(404);
  await Promise.all([a.ctx.close(), c.ctx.close()]);
  void setRole;
});
