import { testDb, testSku } from "./db";

/** Direct-to-database fixtures. They let order tests focus on the order logic instead of re-driving the UI each time. */
export async function seedAddress(email: string) {
  const user = await testDb().user.findUniqueOrThrow({ where: { email } });
  return testDb().address.create({
    data: { userId: user.id, fullName: "Test Buyer", phone: "9876543210", line1: "12 MG Road, Indiranagar", city: "Bengaluru", state: "Karnataka", pincode: "560038", isDefault: true },
  });
}

/** Puts raw quantities in the cart, bypassing the per-line and stock caps the UI/actions apply (so the checkout's own checks are what is tested). */
export async function seedCart(email: string, lines: { productId: string; quantity: number }[]) {
  const db = testDb();
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  const cart = await db.cart.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
  await db.cartItem.deleteMany({ where: { cartId: cart.id } });
  await db.cartItem.createMany({ data: lines.map((l) => ({ cartId: cart.id, ...l })) });
  return cart;
}

export async function makeProduct(opts: { stock: number; pricePaise?: number; status?: "PUBLISHED" | "DRAFT" | "ARCHIVED" }) {
  const db = testDb();
  const sku = testSku();
  const cat = await db.category.findFirstOrThrow();
  const id = `prod_t${Math.random().toString(36).slice(2, 9)}`;
  await db.product.create({
    data: {
      id, slug: `tst-${sku.toLowerCase()}`, sku, name: `Test item ${sku}`, brand: "Testbrand", categoryId: cat.id, tagline: "t",
      description: "A test product description", highlights: ["a"], pricePaise: opts.pricePaise ?? 50_000, status: opts.status ?? "PUBLISHED",
      artKind: "headphones", artAccent: "#000", artTone: "ink", artTile: "#fff", listedAt: new Date(),
      inventory: { create: { quantity: opts.stock } },
    },
  });
  return id;
}

export const stockOf = async (productId: string) => (await testDb().inventoryItem.findUniqueOrThrow({ where: { productId } })).quantity;
export const ordersOf = (email: string) => testDb().order.findMany({ where: { user: { email } }, include: { items: true, events: true }, orderBy: { createdAt: "asc" } });
export const cartOf = async (email: string) => {
  const u = await testDb().user.findUnique({ where: { email }, include: { cart: { include: { items: true } } } });
  return Object.fromEntries((u?.cart?.items ?? []).map((i) => [i.productId, i.quantity]));
};
