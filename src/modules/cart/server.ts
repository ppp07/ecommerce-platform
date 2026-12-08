import "server-only";

import { randomUUID } from "node:crypto";

import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { MAX_QTY_PER_LINE } from "./types";

/**
 * Server-side cart. The browser only ever says "product X, quantity N"; everything else (price, stock,
 * whether the product is even for sale) is decided here from the database. Prices are never stored on cart
 * rows, so totals are always computed from the current product price.
 */
export type CartSnapshotLine = {
  productId: string;
  qty: number;
  unitPaise: number;
  lineTotalPaise: number;
  /** Units currently purchasable (on hand minus reserved). */
  available: number;
};
export type CartSnapshot = { version: number; lines: CartSnapshotLine[]; count: number; subtotalPaise: number };

type Tx = Prisma.TransactionClient;

async function snapshot(tx: Tx, userId: string): Promise<CartSnapshot> {
  const cart = await tx.cart.findUnique({
    where: { userId },
    include: {
      items: {
        orderBy: { createdAt: "asc" },
        include: { product: { select: { status: true, pricePaise: true, inventory: { select: { quantity: true, reserved: true } } } } },
      },
    },
  });
  const lines: CartSnapshotLine[] = (cart?.items ?? [])
    .filter((i) => i.product.status === "PUBLISHED") // drafts and archived products silently drop out of the cart view
    .map((i) => ({
      productId: i.productId,
      qty: i.quantity,
      unitPaise: i.product.pricePaise,
      lineTotalPaise: i.product.pricePaise * i.quantity,
      available: Math.max(0, (i.product.inventory?.quantity ?? 0) - (i.product.inventory?.reserved ?? 0)),
    }));
  return {
    version: cart?.version ?? 0,
    lines,
    count: lines.reduce((n, l) => n + l.qty, 0),
    subtotalPaise: lines.reduce((n, l) => n + l.lineTotalPaise, 0),
  };
}

/**
 * Get-or-create the user's cart. A single INSERT … ON CONFLICT is race-free; Prisma's own upsert is not
 * (two simultaneous first requests, e.g. sign-in sync plus an add, would collide on the unique userId).
 */
async function ensureCart(tx: Tx, userId: string): Promise<{ id: string }> {
  await tx.$executeRaw`INSERT INTO carts (id, "userId", version, "createdAt", "updatedAt") VALUES (${randomUUID()}, ${userId}, 0, now(), now()) ON CONFLICT ("userId") DO NOTHING`;
  return tx.cart.findUniqueOrThrow({ where: { userId }, select: { id: true } });
}
const bump = (tx: Tx, cartId: string) => tx.$executeRaw`UPDATE carts SET version = version + 1, "updatedAt" = now() WHERE id = ${cartId}`;

/** Atomic "add n units": one INSERT … ON CONFLICT, capped by the line limit and by available stock. */
async function addLine(tx: Tx, cartId: string, productId: string, qty: number) {
  await tx.$executeRaw`
    INSERT INTO cart_items (id, "cartId", "productId", quantity, "createdAt", "updatedAt")
    SELECT ${randomUUID()}, ${cartId}, p.id, LEAST(${qty}::int, ${MAX_QTY_PER_LINE}::int, i.quantity - i.reserved), now(), now()
    FROM products p JOIN inventory_items i ON i."productId" = p.id
    WHERE p.id = ${productId} AND p.status = 'PUBLISHED' AND i.quantity - i.reserved >= 1
    ON CONFLICT ("cartId", "productId") DO UPDATE SET
      quantity = LEAST(cart_items.quantity + ${qty}::int, ${MAX_QTY_PER_LINE}::int, GREATEST(1, (SELECT i2.quantity - i2.reserved FROM inventory_items i2 WHERE i2."productId" = ${productId}))),
      "updatedAt" = now()`;
}

async function setLine(tx: Tx, cartId: string, productId: string, qty: number) {
  if (qty <= 0) {
    await tx.$executeRaw`DELETE FROM cart_items WHERE "cartId" = ${cartId} AND "productId" = ${productId}`;
    return;
  }
  await tx.$executeRaw`
    INSERT INTO cart_items (id, "cartId", "productId", quantity, "createdAt", "updatedAt")
    SELECT ${randomUUID()}, ${cartId}, p.id, LEAST(${qty}::int, ${MAX_QTY_PER_LINE}::int, i.quantity - i.reserved), now(), now()
    FROM products p JOIN inventory_items i ON i."productId" = p.id
    WHERE p.id = ${productId} AND p.status = 'PUBLISHED' AND i.quantity - i.reserved >= 1
    ON CONFLICT ("cartId", "productId") DO UPDATE SET
      quantity = EXCLUDED.quantity, "updatedAt" = now()`;
}

async function mutate(userId: string, fn: (tx: Tx, cartId: string) => Promise<void>): Promise<CartSnapshot> {
  return getDb().$transaction(
    async (tx) => {
      const { id } = await ensureCart(tx, userId);
      await fn(tx, id);
      await bump(tx, id);
      return snapshot(tx, userId);
    },
    // Bursts of simultaneous updates queue for a connection instead of failing after Prisma's 2 s default.
    { maxWait: 15_000, timeout: 15_000 },
  );
}

export const getCartSnapshot = (userId: string) => getDb().$transaction((tx) => snapshot(tx, userId));
export const cartAdd = (userId: string, productId: string, qty: number) => mutate(userId, (tx, id) => addLine(tx, id, productId, qty));
export const cartSetQty = (userId: string, productId: string, qty: number) => mutate(userId, (tx, id) => setLine(tx, id, productId, qty));
export const cartRemove = (userId: string, productId: string) => mutate(userId, (tx, id) => setLine(tx, id, productId, 0));
export const cartClear = (userId: string) => mutate(userId, async (tx, id) => { await tx.cartItem.deleteMany({ where: { cartId: id } }); });

/** Merge a guest cart into the account cart: quantities add up, capped by stock and the per-line limit. */
export const cartMerge = (userId: string, guest: { productId: string; qty: number }[]) =>
  mutate(userId, async (tx, id) => {
    for (const g of guest) await addLine(tx, id, g.productId, g.qty);
  });
