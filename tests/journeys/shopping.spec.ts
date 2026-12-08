import { expect, test, type Locator, type Page } from "@playwright/test";

import { PASSWORD, captureAction, newContext, register, registerVerified, replay, roleContext, signIn, tamper } from "../helpers/auth";
import { cleanupTestData, testDb, testSku, uniqueEmail } from "../helpers/db";

test.afterAll(() => cleanupTestData());

const P1 = { id: "prod_001", name: "Open-back studio headphones" };
const P2 = { id: "prod_002", name: "" };

/** A click before React hydrates the page is silently ignored; wait until the element has its handlers. */
const hydrated = (el: Locator) => expect.poll(() => el.evaluate((n) => Object.keys(n).some((k) => k.startsWith("__reactProps")))).toBe(true);

const cartRows = async (email: string) => {
  const u = await testDb().user.findUnique({ where: { email }, include: { cart: { include: { items: true } } } });
  return Object.fromEntries((u?.cart?.items ?? []).map((i) => [i.productId, i.quantity]));
};
const wishRows = async (email: string) =>
  (await testDb().wishlistItem.findMany({ where: { user: { email } }, select: { productId: true } })).map((w) => w.productId).sort();

/** Adds one unit through the UI and waits for it to land (the add completes after the fly-to-cart animation). */
async function addToCartUI(page: Page, total: number, name = P1.name) {
  await page.goto("/shop");
  const btn = page.getByRole("button", { name: `Add ${name} to cart` });
  await hydrated(btn);
  await btn.click();
  await expect(cartCount(page)).toHaveAttribute("aria-label", `Cart, ${total} ${total === 1 ? "item" : "items"}`);
}
const cartCount = (page: Page) => page.getByRole("link", { name: /^Cart, \d+ items?$/ });

const fillAddress = async (page: Page, v: Partial<Record<"fullName" | "phone" | "line1" | "city" | "state" | "pincode", string>> = {}) => {
  await page.getByLabel("Full name", { exact: true }).fill(v.fullName ?? "Asha Rao");
  await page.getByLabel("Mobile number", { exact: true }).fill(v.phone ?? "98765 43210");
  await page.getByLabel("Address line 1", { exact: true }).fill(v.line1 ?? "12 MG Road, Indiranagar");
  await page.getByLabel("City", { exact: true }).fill(v.city ?? "Bengaluru");
  await page.getByLabel("State", { exact: true }).selectOption(v.state ?? "Karnataka");
  await page.getByLabel("PIN code", { exact: true }).fill(v.pincode ?? "560038");
};


test.describe("guest cart and wishlist merge on sign-in", () => {
  test("guest items are merged into the account, survive reload, logout and a second device", async ({ browser }) => {
    test.setTimeout(120_000);
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    await addToCartUI(page, 1);
    await addToCartUI(page, 2);
    await expect(cartCount(page)).toHaveAttribute("aria-label", "Cart, 2 items");
    await page.getByRole("button", { name: `Add ${P1.name} to wishlist` }).first().click();
    await expect(page.getByRole("link", { name: "Wishlist, 1 item" })).toBeVisible();

    const { email } = await register(page);
    await expect.poll(() => cartRows(email)).toEqual({ [P1.id]: 2 });
    expect(await wishRows(email)).toEqual([P1.id]);
    // The guest copy is gone, so nothing can be counted twice.
    expect(await page.evaluate(() => localStorage.getItem("aporia:demo:cart:v1"))).toBe("[]");

    await page.goto("/cart");
    await expect(cartCount(page)).toHaveAttribute("aria-label", "Cart, 2 items");
    await page.reload();
    await expect(cartCount(page)).toHaveAttribute("aria-label", "Cart, 2 items");

    // Quantity changes and removal persist.
    await page.getByRole("button", { name: `Increase quantity of ${P1.name}` }).click();
    await expect.poll(() => cartRows(email)).toEqual({ [P1.id]: 3 });
    await page.getByRole("button", { name: `Decrease quantity of ${P1.name}` }).click();
    await expect.poll(() => cartRows(email)).toEqual({ [P1.id]: 2 });

    // Sign out: the browser shows an empty guest cart, the database keeps the account cart.
    await page.goto("/account");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/cart");
    await expect(page.getByText("Your cart is empty.")).toBeVisible();
    expect(await cartRows(email)).toEqual({ [P1.id]: 2 });

    // A different device signs in and sees the same cart and wishlist.
    const other = await newContext(browser);
    const op = await other.newPage();
    await signIn(op, email);
    await expect(op).toHaveURL(/\/account/);
    await op.goto("/cart");
    await expect(op.getByRole("button", { name: `Decrease quantity of ${P1.name}` })).toBeVisible();
    await expect(cartCount(op)).toHaveAttribute("aria-label", "Cart, 2 items");
    await op.goto("/wishlist");
    await expect(op.getByRole("heading", { name: P1.name })).toBeVisible();

    // Removing on one device shows up on the other after it regains focus.
    await op.getByRole("button", { name: `Remove ${P1.name} from wishlist` }).first().click();
    await expect.poll(() => wishRows(email)).toEqual([]);
    await page.goto("/wishlist");
    await signIn(page, email);
    await page.goto("/wishlist");
    await expect(page.getByText("Nothing saved yet.")).toBeVisible();
    await ctx.close(); await other.close();
  });

  test("merging adds quantities to what the account already holds, capped per line", async ({ browser }) => {
    test.setTimeout(120_000);
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const email = await registerVerified(page);
    for (let i = 0; i < 3; i++) await addToCartUI(page, i + 1);
    await expect.poll(() => cartRows(email)).toEqual({ [P1.id]: 3 });
    await page.goto("/account");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    for (let i = 0; i < 9; i++) await addToCartUI(page, i + 1); // guest cart: 9
    await signIn(page, email);
    await expect(page).toHaveURL(/\/account/);
    await expect.poll(() => cartRows(email)).toEqual({ [P1.id]: 10 }); // 3 + 9 = 12, capped at the per-line limit of 10
    await ctx.close();
  });
});

test.describe("cart integrity", () => {
  test("the server caps quantities by stock and rejects invalid requests; prices are never accepted from the browser", async ({ browser }) => {
    const { ctx, page, email } = await roleContext(browser, "CUSTOMER");
    // A published product with only 2 units, inserted directly (a catalogue shape the storefront cache has not seen).
    const db = testDb();
    const sku = testSku();
    const cat = await db.category.findFirstOrThrow();
    const mk = async (suffix: string, status: "PUBLISHED" | "DRAFT", stock: number) => {
      const id = `prod_t${Math.random().toString(36).slice(2, 9)}`;
      await db.product.create({ data: { id, slug: `tst-${sku.toLowerCase()}-${suffix.toLowerCase()}`, sku: `${sku}-${suffix}`, name: `T ${suffix}`, brand: "T", categoryId: cat.id, tagline: "t", description: "A test product description", highlights: ["a"], pricePaise: 12345, status, artKind: "headphones", artAccent: "#000", artTone: "ink", artTile: "#fff", listedAt: new Date(), inventory: { create: { quantity: stock } } } });
      return id;
    };
    const scarce = await mk("S", "PUBLISHED", 2);
    const draft = await mk("D", "DRAFT", 50);

    await page.goto("/shop");
    await hydrated(page.getByRole("button", { name: `Add ${P1.name} to cart` }));
    const real = await captureAction(page, async () => { await page.getByRole("button", { name: `Add ${P1.name} to cart` }).click(); }, `"${P1.id}",1]`);
    const body = (id: string, qty: string) => tamper(real, `"${P1.id}",1]`, `"${id}",${qty}]`);

    await replay(ctx, body(scarce, "9"));
    expect((await cartRows(email))[scarce], "capped by stock").toBe(2);
    await replay(ctx, body(draft, "1"));
    expect((await cartRows(email))[draft], "draft products cannot be carted").toBeUndefined();
    await replay(ctx, body("prod_does_not_exist", "1"));
    await replay(ctx, body(P1.id, "-5"));
    await replay(ctx, body(P1.id, "9999"));
    await replay(ctx, body(P1.id, "1.5"));
    const after = await cartRows(email);
    expect(after[P1.id], "invalid quantities are ignored").toBeUndefined();
    expect(Object.keys(after)).toEqual([scarce]);
    // No price is stored on cart rows at all: totals can only come from the products table.
    const cols = await db.$queryRaw<{ column_name: string }[]>`SELECT column_name FROM information_schema.columns WHERE table_name = 'cart_items'`;
    expect(cols.map((c) => c.column_name).some((n) => /price|total/i.test(n))).toBe(false);
    await ctx.close();
  });

  test("concurrent adds never exceed the per-line limit or corrupt the cart", async ({ browser }) => {
    const { ctx, page, email } = await roleContext(browser, "CUSTOMER");
    await page.goto("/shop");
    await hydrated(page.getByRole("button", { name: `Add ${P1.name} to cart` }));
    const real = await captureAction(page, async () => { await page.getByRole("button", { name: `Add ${P1.name} to cart` }).click(); }, `"${P1.id}",1]`);
    const results = await Promise.all(Array.from({ length: 20 }, () => replay(ctx, real)));
    expect(results.every((r) => r.status < 500)).toBe(true);
    expect(await cartRows(email)).toEqual({ [P1.id]: 10 });
    expect(await testDb().cartItem.count({ where: { cart: { user: { email } } } })).toBe(1); // no duplicate rows
    await ctx.close();
  });

  test("one customer cannot touch another customer's cart or wishlist", async ({ browser }) => {
    const a = await roleContext(browser, "CUSTOMER");
    const b = await roleContext(browser, "CUSTOMER");
    await addToCartUI(a.page, 1);
    await expect.poll(() => cartRows(a.email)).toEqual({ [P1.id]: 1 });
    // B replays A's captured request: it is applied to B's own cart (the user comes from B's session), never A's.
    await b.page.goto("/shop");
    await a.page.goto("/shop");
    await hydrated(a.page.getByRole("button", { name: `Add ${P1.name} to cart` }));
    const real = await captureAction(a.page, async () => { await a.page.getByRole("button", { name: `Add ${P1.name} to cart` }).click(); }, `"${P1.id}",1]`);
    await replay(b.ctx, real);
    await expect.poll(() => cartRows(b.email)).toEqual({ [P1.id]: 1 });
    expect(await cartRows(a.email)).toEqual({ [P1.id]: 1 });
    // An anonymous caller gets nothing and changes nothing.
    const anon = await newContext(browser);
    const res = await replay(anon, real);
    expect(res.text).toContain("Sign in");
    expect(await cartRows(a.email)).toEqual({ [P1.id]: 1 });
    await a.ctx.close(); await b.ctx.close(); await anon.close();
  });
});

test.describe("profile and addresses", () => {
  test("profile edits persist; marketing consent is timestamped; role and email cannot change", async ({ browser }) => {
    const { ctx, page, email } = await roleContext(browser, "CUSTOMER");
    await page.goto("/account");
    await page.getByLabel("Full name", { exact: true }).fill("Asha Rao");
    await page.getByLabel("Mobile number", { exact: true }).fill("+91 98765-43210");
    await page.getByLabel(/Email me occasional news/).check();
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Profile saved" })).toBeVisible();
    let u = await testDb().user.findUniqueOrThrow({ where: { email } });
    expect([u.name, u.phone, u.marketingConsent, u.role]).toEqual(["Asha Rao", "9876543210", true, "CUSTOMER"]);
    expect(u.marketingConsentAt).not.toBeNull();
    await page.getByLabel(/Email me occasional news/).uncheck();
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect.poll(async () => (await testDb().user.findUniqueOrThrow({ where: { email } })).marketingConsent).toBe(false);
    u = await testDb().user.findUniqueOrThrow({ where: { email } });
    expect(u.marketingConsentAt).toBeNull();

    await page.getByLabel("Mobile number", { exact: true }).fill("12345");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByText(/10-digit Indian mobile number/)).toBeVisible();
    expect((await testDb().user.findUniqueOrThrow({ where: { email } })).phone).toBe("9876543210");
    await ctx.close();
  });

  test("addresses: validation, default handling, edit and delete", async ({ browser }) => {
    const { ctx, page, email } = await roleContext(browser, "CUSTOMER");
    await page.goto("/account/addresses");
    await page.getByRole("button", { name: "Add an address" }).click();

    const bad: [string, Parameters<typeof fillAddress>[1], RegExp][] = [
      ["pincode starting with 0", { pincode: "012345" }, /6-digit PIN/],
      ["short pincode", { pincode: "5600" }, /6-digit PIN/],
      ["letters in pincode", { pincode: "56OO38" }, /6-digit PIN/],
      ["landline phone", { phone: "0802345678" }, /10-digit Indian mobile/],
      ["short phone", { phone: "12345" }, /10-digit Indian mobile/],
      ["markup in name", { fullName: "<script>alert(1)</script>" }, /special characters/],
      ["tiny address", { line1: "x" }, /Address line 1/],
    ];
    for (const [label, over, msg] of bad) {
      await fillAddress(page, over);
      await page.evaluate(() => document.querySelectorAll("form").forEach((f) => f.setAttribute("novalidate", "")));
      await page.getByRole("button", { name: "Save address" }).click();
      await expect(page.getByText(msg).first(), label).toBeVisible();
      expect(await testDb().address.count({ where: { user: { email } } }), label).toBe(0);
    }

    await fillAddress(page);
    await page.getByRole("button", { name: "Save address" }).click();
    await expect(page.getByText("Default", { exact: true })).toBeVisible(); // the first address is the default
    const rows = await testDb().address.findMany({ where: { user: { email } } });
    expect(rows).toHaveLength(1);
    expect([rows[0].phone, rows[0].isDefault]).toEqual(["9876543210", true]);

    await page.getByRole("button", { name: "Add an address" }).click();
    await fillAddress(page, { fullName: "Office Desk", line1: "4 Cyber Towers, Hitec City", city: "Hyderabad", state: "Telangana", pincode: "500081" });
    await page.getByLabel("Use as my default address").check();
    await page.getByRole("button", { name: "Save address" }).click();
    await expect.poll(async () => (await testDb().address.findMany({ where: { user: { email }, isDefault: true } })).map((a) => a.fullName)).toEqual(["Office Desk"]);

    // Deleting the default promotes the remaining address.
    await page.getByRole("button", { name: "Delete address for Office Desk" }).click();
    await expect.poll(async () => (await testDb().address.findMany({ where: { user: { email } } })).map((a) => [a.fullName, a.isDefault])).toEqual([["Asha Rao", true]]);
    await expect(page.getByText("Office Desk")).toHaveCount(0);

    // Edit.
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByLabel("City", { exact: true }).fill("Mysuru");
    await page.getByRole("button", { name: "Save address" }).click();
    await expect.poll(async () => (await testDb().address.findFirstOrThrow({ where: { user: { email } } })).city).toBe("Mysuru");
    await ctx.close();
  });

  test("a customer cannot read, edit, delete or default another customer's address", async ({ browser }) => {
    const a = await roleContext(browser, "CUSTOMER");
    const b = await roleContext(browser, "CUSTOMER");
    await a.page.goto("/account/addresses");
    await a.page.getByRole("button", { name: "Add an address" }).click();
    await fillAddress(a.page, { fullName: "Alice Private" });
    await a.page.getByRole("button", { name: "Save address" }).click();
    await expect.poll(() => testDb().address.count({ where: { user: { email: a.email } } })).toBe(1);
    const victim = await testDb().address.findFirstOrThrow({ where: { user: { email: a.email } } });

    await b.page.goto("/account/addresses");
    await expect(b.page.getByText("Alice Private")).toHaveCount(0);

    // Capture a real "delete" request from A's own UI, then replay it as B (and as nobody).
    await a.page.goto("/account/addresses");
    const del = await captureAction(a.page, async () => { await a.page.getByRole("button", { name: "Delete address for Alice Private" }).click(); });
    expect(del.body.toString("latin1")).toContain(victim.id);
    await replay(b.ctx, del);
    const anon = await newContext(browser);
    await replay(anon, del);
    expect(await testDb().address.count({ where: { id: victim.id } }), "address must survive").toBe(1);
    await replay(a.ctx, del); // the owner can
    expect(await testDb().address.count({ where: { id: victim.id } })).toBe(0);
    await a.ctx.close(); await b.ctx.close(); await anon.close();
    void P2; void uniqueEmail; void PASSWORD;
  });
});
