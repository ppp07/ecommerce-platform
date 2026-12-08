import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { captureAction, newContext, register, replay, roleContext, tamper, type CapturedAction } from "../helpers/auth";
import { cleanupTestData, testDb } from "../helpers/db";
import { cartOf, makeProduct, ordersOf, seedAddress, seedCart, stockOf } from "../helpers/shop";

test.afterAll(() => cleanupTestData());

const hydrated = (el: Locator) => expect.poll(() => el.evaluate((n) => Object.keys(n).some((k) => k.startsWith("__reactProps")))).toBe(true);
const placeButton = (page: Page) => page.getByRole("button", { name: /Place test order/ });

/** A verified customer with a saved address and the given cart lines. */
async function buyer(browser: Browser, lines: { productId: string; quantity: number }[]) {
  const c = await roleContext(browser, "CUSTOMER");
  const address = await seedAddress(c.email);
  await seedCart(c.email, lines);
  return { ...c, address };
}

/** Opens checkout and lets the browser build the real "place order" request, aborting it before the server sees it. */
async function captureOrder(page: Page): Promise<CapturedAction> {
  await page.goto("/checkout");
  await hydrated(placeButton(page));
  return captureAction(page, async () => { await placeButton(page).click(); }, "idempotencyKey");
}

const prod = async (id: string) => testDb().product.findUniqueOrThrow({ where: { id } });

test.describe("checkout journey", () => {
  test("a customer completes a test order; it persists, empties the cart and reduces stock", async ({ browser }) => {
    test.setTimeout(120_000);
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const { email } = await (async () => { const r = await register(page); return r; })();
    const user = await testDb().user.findUniqueOrThrow({ where: { email } });
    await testDb().user.update({ where: { id: user.id }, data: { emailVerified: true } });

    const P1 = "prod_001";
    const before = await stockOf(P1);
    const price = (await prod(P1)).pricePaise;
    await seedCart(email, [{ productId: P1, quantity: 2 }]);

    // No address yet: checkout explains what to do and cannot be submitted.
    await page.goto("/checkout");
    await expect(page.getByText("You have no saved address yet.")).toBeVisible();
    await expect(placeButton(page)).toBeDisabled();
    await seedAddress(email);
    await page.reload();

    await expect(page.getByRole("heading", { name: "Test payment" })).toBeVisible();
    await expect(page.getByText("No payment is taken")).toBeVisible();
    await hydrated(placeButton(page));
    await placeButton(page).click();
    await expect(page).toHaveURL(/\/checkout\/confirmation\//);
    await expect(page.getByText("no payment was taken")).toBeVisible();

    const [order] = await ordersOf(email);
    expect(order.status).toBe("PENDING");
    expect([order.paymentMode, order.paymentStatus]).toEqual(["TEST", "NOT_COLLECTED"]);
    expect(order.items).toHaveLength(1);
    expect([order.items[0].name, order.items[0].unitPricePaise, order.items[0].quantity, order.items[0].lineTotalPaise]).toEqual(["Open-back studio headphones", price, 2, price * 2]);
    expect(order.subtotalPaise).toBe(price * 2);
    expect(order.totalPaise).toBe(order.subtotalPaise + order.shippingPaise);
    expect(order.shipPincode).toBe("560038");
    expect(order.events.map((e) => e.toStatus)).toEqual(["PENDING"]);
    expect(await stockOf(P1)).toBe(before - 2);
    expect(await testDb().inventoryMovement.count({ where: { productId: P1, reason: "ORDER", note: order.number } })).toBe(1);
    expect(await cartOf(email)).toEqual({});
    await expect(page.getByRole("link", { name: /^Cart, 0 items$/ })).toBeVisible();

    // History and detail.
    await page.goto("/account/orders");
    await expect(page.getByRole("link", { name: new RegExp(order.number) })).toBeVisible();
    await page.getByRole("link", { name: new RegExp(order.number) }).click();
    await expect(page.getByRole("heading", { name: `Order ${order.number}` })).toBeVisible();
    await expect(page.getByText("Open-back studio headphones")).toBeVisible();
    await expect(page.getByText("Test order · no payment taken")).toBeVisible();

    // Snapshots: a later catalogue price change does not rewrite history.
    await testDb().product.update({ where: { id: P1 }, data: { pricePaise: price + 100 } });
    try {
      await page.reload();
      await expect(page.getByText("Open-back studio headphones")).toBeVisible();
      expect((await ordersOf(email))[0].items[0].unitPricePaise).toBe(price);
    } finally {
      await testDb().product.update({ where: { id: P1 }, data: { pricePaise: price } });
    }
    await ctx.close();
  });

  test("anonymous and unverified customers cannot check out", async ({ browser }) => {
    const anon = await newContext(browser);
    const ap = await anon.newPage();
    for (const [path, re] of [["/checkout", /\/login\?next=%2Fcheckout/], ["/checkout/confirmation/x", /\/login/], ["/account/orders", /\/login/]] as const) {
      await ap.goto(path);
      await expect(ap, path).toHaveURL(re);
    }

    // An unverified customer is sent to verification, and a forged order request creates nothing.
    const verified = await buyer(browser, [{ productId: "prod_001", quantity: 1 }]);
    const forged = await captureOrder(verified.page);
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    const { email } = await register(page);
    const address = await seedAddress(email);
    await seedCart(email, [{ productId: "prod_001", quantity: 1 }]);
    await page.goto("/checkout");
    await expect(page).toHaveURL(/\/verify-email\?next=%2Fcheckout/);
    const stock = await stockOf("prod_001");
    const res = await replay(ctx, tamper(forged, verified.address.id, address.id));
    expect(res.text).toContain("Verify your email");
    expect(await ordersOf(email)).toHaveLength(0);
    expect(await stockOf("prod_001")).toBe(stock);
    expect(await cartOf(email)).toEqual({ prod_001: 1 });
    await ctx.close(); await anon.close(); await verified.ctx.close();
  });
});

test.describe("server-side verification and rollback", () => {
  test("a tampered or stale total is rejected; a rejected checkout changes nothing", async ({ browser }) => {
    const p = await makeProduct({ stock: 5, pricePaise: 120_000 });
    const b = await buyer(browser, [{ productId: p, quantity: 2 }]);
    const real = await captureOrder(b.page);
    const total = 240_000; // 2 × ₹1,200, free shipping
    expect(real.body.toString("latin1")).toContain(String(total));

    // The browser claims a lower total than the database price implies.
    const cheap = await replay(b.ctx, tamper(real, `\r\n\r\n${total}\r\n`, `\r\n\r\n${total - 150_000}\r\n`));
    expect(cheap.text).toContain("Prices or shipping changed");
    // The price changes after the shopper opened checkout.
    await testDb().product.update({ where: { id: p }, data: { pricePaise: 130_000 } });
    const stale = await replay(b.ctx, real);
    expect(stale.text).toContain("Prices or shipping changed");

    expect(await ordersOf(b.email)).toHaveLength(0);
    expect(await stockOf(p)).toBe(5);
    expect(await cartOf(b.email)).toEqual({ [p]: 2 });

    // With the current price it goes through, charged at the DATABASE price.
    await testDb().product.update({ where: { id: p }, data: { pricePaise: 120_000 } });
    await replay(b.ctx, real);
    const [order] = await ordersOf(b.email);
    expect(order.totalPaise).toBe(total);
    await b.ctx.close();
  });

  test("insufficient stock, unpublished items and foreign addresses are refused with no partial order or stock change", async ({ browser }) => {
    const ok = await makeProduct({ stock: 5 });
    const scarce = await makeProduct({ stock: 1 });
    const draft = await makeProduct({ stock: 9, status: "DRAFT" });
    const b = await buyer(browser, [{ productId: ok, quantity: 2 }]);
    const real = await captureOrder(b.page);

    // Two lines where the second cannot be satisfied: the first line's stock must not be touched either.
    await seedCart(b.email, [{ productId: ok, quantity: 2 }, { productId: scarce, quantity: 2 }]);
    // (The captured request claims ₹1,000; re-point it at each cart's true total so the price check passes and the stock check is what fires.)
    const claim = (paise: number) => tamper(real, "\r\n\r\n100000\r\n", `\r\n\r\n${paise}\r\n`);
    const short = await replay(b.ctx, claim(200_000));
    expect(short.text).toMatch(/Only 1 of Test item/);
    expect([await stockOf(ok), await stockOf(scarce)]).toEqual([5, 1]);

    await seedCart(b.email, [{ productId: draft, quantity: 1 }]);
    expect((await replay(b.ctx, claim(50_000 + 7_900))).text).toContain("no longer available");
    await seedCart(b.email, []);
    expect((await replay(b.ctx, real)).text).toContain("cart is empty");

    // Someone else's address.
    const other = await buyer(browser, [{ productId: ok, quantity: 1 }]);
    await seedCart(b.email, [{ productId: ok, quantity: 1 }]);
    expect((await replay(b.ctx, tamper(real, b.address.id, other.address.id))).text).toContain("saved delivery addresses");

    expect(await ordersOf(b.email)).toHaveLength(0);
    expect(await stockOf(ok)).toBe(5);
    expect(await testDb().inventoryMovement.count({ where: { productId: { in: [ok, scarce] }, reason: "ORDER" } })).toBe(0);
    await b.ctx.close(); await other.ctx.close();
  });

  test("concurrent buyers cannot oversell: 3 customers, 2 units, exactly 2 orders", async ({ browser }) => {
    const p = await makeProduct({ stock: 2 });
    const buyers = await Promise.all([0, 1, 2].map(() => buyer(browser, [{ productId: p, quantity: 1 }])));
    const reqs = await Promise.all(buyers.map((b) => captureOrder(b.page)));
    await Promise.all(buyers.map((b, i) => replay(b.ctx, reqs[i])));
    const counts = await Promise.all(buyers.map(async (b) => (await ordersOf(b.email)).length));
    expect(counts.reduce((a, b) => a + b, 0)).toBe(2);
    expect(await stockOf(p)).toBe(0);
    // The customer who lost still has the item in the cart and no order.
    const loser = buyers[counts.findIndex((c) => c === 0)];
    expect(await cartOf(loser.email)).toEqual({ [p]: 1 });
    expect(await testDb().inventoryMovement.count({ where: { productId: p, reason: "ORDER" } })).toBe(2);
    await Promise.all(buyers.map((b) => b.ctx.close()));
  });

  test("double-submitting the same checkout creates exactly one order", async ({ browser }) => {
    const p = await makeProduct({ stock: 10 });
    const b = await buyer(browser, [{ productId: p, quantity: 3 }]);
    const real = await captureOrder(b.page);
    await Promise.all(Array.from({ length: 6 }, () => replay(b.ctx, real)));
    expect(await ordersOf(b.email)).toHaveLength(1);
    expect(await stockOf(p)).toBe(7);
    await b.ctx.close();
  });
});

test.describe("order privacy and customer cancellation", () => {
  test("customers cannot see, cancel or confirm each other's orders", async ({ browser }) => {
    const p = await makeProduct({ stock: 5 });
    const a = await buyer(browser, [{ productId: p, quantity: 1 }]);
    await a.page.goto("/checkout");
    await hydrated(placeButton(a.page));
    await placeButton(a.page).click();
    await expect(a.page).toHaveURL(/\/checkout\/confirmation\//);
    const [order] = await ordersOf(a.email);

    const b = await roleContext(browser, "CUSTOMER");
    for (const path of [`/account/orders/${order.id}`, `/checkout/confirmation/${order.id}`]) expect((await b.page.goto(path))?.status(), path).toBe(404);
    await b.page.goto("/account/orders");
    await expect(b.page.getByText(order.number)).toHaveCount(0);

    // A's own "cancel" request, replayed by B and by nobody, does nothing.
    await a.page.goto(`/account/orders/${order.id}`);
    await hydrated(a.page.getByRole("button", { name: "Cancel this order" }));
    await a.page.getByRole("button", { name: "Cancel this order" }).click();
    const cancel = await captureAction(a.page, async () => { await a.page.getByRole("button", { name: "Cancel order", exact: true }).click(); }, order.id);
    await replay(b.ctx, cancel);
    const anon = await newContext(browser);
    await replay(anon, cancel);
    expect((await testDb().order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PENDING");
    expect(await stockOf(p)).toBe(4);

    // The owner can cancel while it is pending: stock returns once, history records it.
    await replay(a.ctx, cancel);
    await replay(a.ctx, cancel); // repeating is harmless
    const done = await testDb().order.findUniqueOrThrow({ where: { id: order.id }, include: { events: true } });
    expect(done.status).toBe("CANCELLED");
    expect(await stockOf(p)).toBe(5);
    expect(done.events.map((e) => e.toStatus)).toEqual(["PENDING", "CANCELLED"]);
    expect(await testDb().inventoryMovement.count({ where: { productId: p, reason: "ORDER_CANCEL" } })).toBe(1);
    await a.ctx.close(); await b.ctx.close(); await anon.close();
  });
});

test.describe("admin order management", () => {
  async function pendingOrder(browser: Browser, qty = 2) {
    const p = await makeProduct({ stock: 10 });
    const b = await buyer(browser, [{ productId: p, quantity: qty }]);
    await b.page.goto("/checkout");
    await hydrated(placeButton(b.page));
    await placeButton(b.page).click();
    await expect(b.page).toHaveURL(/\/checkout\/confirmation\//);
    const [order] = await ordersOf(b.email);
    return { ...b, p, order };
  }

  test("an admin moves an order through its lifecycle; the customer sees each change; cancelling restocks", async ({ browser }) => {
    test.setTimeout(120_000);
    const o = await pendingOrder(browser);
    const admin = await roleContext(browser, "ADMIN");

    await admin.page.goto("/admin/orders");
    await admin.page.getByLabel("Search orders").fill(o.order.number);
    await admin.page.getByRole("button", { name: "Search", exact: true }).click();
    await admin.page.getByRole("link", { name: o.order.number }).click();
    await expect(admin.page.getByText("test order, no payment collected")).toBeVisible();

    for (const [button, status] of [["Start processing", "PROCESSING"], ["Mark shipped", "SHIPPED"], ["Mark delivered", "DELIVERED"]] as const) {
      await hydrated(admin.page.getByRole("button", { name: button }));
      await admin.page.getByRole("button", { name: button }).click();
      await expect.poll(async () => (await testDb().order.findUniqueOrThrow({ where: { id: o.order.id } })).status).toBe(status);
    }
    await expect(admin.page.getByText("No further changes are possible")).toBeVisible();
    await o.page.goto(`/account/orders/${o.order.id}`);
    await expect(o.page.getByText("delivered", { exact: false }).first()).toBeVisible();
    expect(await o.page.getByRole("button", { name: "Cancel this order" }).count()).toBe(0); // no longer cancellable
    const events = await testDb().orderEvent.findMany({ where: { orderId: o.order.id }, orderBy: { createdAt: "asc" } });
    expect(events.map((e) => e.toStatus)).toEqual(["PENDING", "PROCESSING", "SHIPPED", "DELIVERED"]);
    expect(await stockOf(o.p)).toBe(8); // delivered orders keep their stock deducted

    // A second order, cancelled by the admin: stock comes back and the action is audited.
    const o2 = await pendingOrder(browser, 3);
    expect(await stockOf(o2.p)).toBe(7);
    await admin.page.goto(`/admin/orders/${o2.order.id}`);
    await hydrated(admin.page.getByRole("button", { name: "Start processing" }));
    await admin.page.getByRole("button", { name: "Cancel order" }).click();
    await admin.page.getByRole("dialog").getByRole("button", { name: "Cancel order" }).click();
    await expect.poll(() => stockOf(o2.p)).toBe(10);
    const audit = await testDb().auditLog.findMany({ where: { entityId: o2.order.id } });
    expect(audit.map((a) => a.action)).toContain("order.cancelled");
    await Promise.all([o.ctx.close(), o2.ctx.close(), admin.ctx.close()]);
  });

  test("illegal and conflicting transitions are refused; customers and anonymous callers cannot change status", async ({ browser }) => {
    const o = await pendingOrder(browser, 1);
    const admin = await roleContext(browser, "ADMIN");
    await admin.page.goto(`/admin/orders/${o.order.id}`);
    await hydrated(admin.page.getByRole("button", { name: "Start processing" }));
    const toProcessing = await captureAction(admin.page, async () => { await admin.page.getByRole("button", { name: "Start processing" }).click(); }, o.order.id);
    // Rewrite the same request into other targets: PENDING → DELIVERED is not a legal move.
    const skip = tamper(toProcessing, '"PROCESSING"', '"DELIVERED"');
    expect((await replay(admin.ctx, skip)).text).toContain("cannot become");
    expect((await testDb().order.findUniqueOrThrow({ where: { id: o.order.id } })).status).toBe("PENDING");

    // A customer and an anonymous caller replaying the legitimate admin request change nothing.
    const anon = await newContext(browser);
    await replay(o.ctx, toProcessing);
    await replay(anon, toProcessing);
    expect((await testDb().order.findUniqueOrThrow({ where: { id: o.order.id } })).status).toBe("PENDING");
    expect((await o.page.goto("/admin/orders"))?.status()).toBe(404);

    // Staff may update orders; the admin's identical request then hits a stale status.
    const staff = await roleContext(browser, "STAFF");
    await replay(staff.ctx, toProcessing);
    expect((await testDb().order.findUniqueOrThrow({ where: { id: o.order.id } })).status).toBe("PROCESSING");
    expect((await replay(admin.ctx, toProcessing)).text).toContain("cannot become");

    // Racing cancel vs ship: exactly one wins and the stock agrees with the winner.
    const toShipped = tamper(toProcessing, '"PROCESSING"', '"SHIPPED"');
    const toCancelled = tamper(toProcessing, '"PROCESSING"', '"CANCELLED"');
    await Promise.all([replay(admin.ctx, toShipped), replay(staff.ctx, toCancelled)]);
    const final = await testDb().order.findUniqueOrThrow({ where: { id: o.order.id } });
    expect(["SHIPPED", "CANCELLED"]).toContain(final.status);
    expect(await stockOf(o.p)).toBe(final.status === "CANCELLED" ? 10 : 9);
    await Promise.all([o.ctx.close(), admin.ctx.close(), staff.ctx.close(), anon.close()]);
  });
});

test.describe("database integrity", () => {
  test("the database itself refuses an order that claims payment or does not add up", async ({ browser }) => {
    const p = await makeProduct({ stock: 3 });
    const b = await buyer(browser, [{ productId: p, quantity: 1 }]);
    await b.page.goto("/checkout");
    await hydrated(placeButton(b.page));
    await placeButton(b.page).click();
    await expect(b.page).toHaveURL(/\/checkout\/confirmation\//);
    const [order] = await ordersOf(b.email);
    const db = testDb();
    await expect(db.$executeRaw`UPDATE orders SET "paymentStatus" = 'PAID' WHERE id = ${order.id}`).rejects.toThrow();
    await expect(db.$executeRaw`UPDATE orders SET "totalPaise" = "totalPaise" + 1 WHERE id = ${order.id}`).rejects.toThrow();
    await expect(db.$executeRaw`UPDATE inventory_items SET quantity = -1 WHERE "productId" = ${p}`).rejects.toThrow();
    await expect(db.$executeRaw`UPDATE order_items SET quantity = 0 WHERE "orderId" = ${order.id}`).rejects.toThrow();
    await b.ctx.close();
  });
});
