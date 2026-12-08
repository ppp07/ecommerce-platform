import "server-only";

import { getDb } from "@/lib/db";

export const MAX_WISHLIST = 200;

/** Ids of the user's wishlisted products that are still for sale, oldest first. */
export async function listWishlist(userId: string): Promise<string[]> {
  const rows = await getDb().wishlistItem.findMany({ where: { userId, product: { status: "PUBLISHED" } }, orderBy: { createdAt: "asc" }, select: { productId: true } });
  return rows.map((r) => r.productId);
}

/** Idempotent: ends with the product present (`wanted`) or absent, however often it is called. */
export async function setWishlisted(userId: string, productId: string, wanted: boolean): Promise<string[]> {
  const db = getDb();
  if (!wanted) await db.wishlistItem.deleteMany({ where: { userId, productId } });
  else {
    const [count, product] = await Promise.all([db.wishlistItem.count({ where: { userId } }), db.product.findFirst({ where: { id: productId, status: "PUBLISHED" }, select: { id: true } })]);
    if (product && count < MAX_WISHLIST) await db.wishlistItem.createMany({ data: [{ userId, productId }], skipDuplicates: true });
  }
  return listWishlist(userId);
}

export async function mergeWishlist(userId: string, ids: string[]): Promise<string[]> {
  const db = getDb();
  const valid = await db.product.findMany({ where: { id: { in: ids }, status: "PUBLISHED" }, select: { id: true } });
  const room = Math.max(0, MAX_WISHLIST - (await db.wishlistItem.count({ where: { userId } })));
  await db.wishlistItem.createMany({ data: valid.slice(0, room).map((p) => ({ userId, productId: p.id })), skipDuplicates: true });
  return listWishlist(userId);
}
