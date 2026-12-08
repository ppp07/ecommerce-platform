import "server-only";

import { randomInt, randomUUID } from "node:crypto";

import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { totals } from "./pricing";
import { canTransition, type OrderStatusName } from "./transitions";

/**
 * Order creation and status changes. Everything that must be all-or-nothing happens in ONE database
 * transaction: price verification, stock decrement, order + items + history rows, and clearing the cart.
 * Any failure rolls the whole thing back, so a failed checkout leaves no order and no changed stock.
 *
 * TEST CHECKOUT: no payment is taken. Orders are created with paymentMode TEST / NOT_COLLECTED (CHECK-enforced).
 */
export type CheckoutErrorCode = "EMPTY" | "ADDRESS" | "UNAVAILABLE" | "OUT_OF_STOCK" | "PRICE_CHANGED";

export class CheckoutError extends Error {
  constructor(public readonly code: CheckoutErrorCode, message: string, public readonly detail?: Record<string, unknown>) {
    super(message);
  }
}

export type PlaceOrderInput = { userId: string; email: string; addressId: string; idempotencyKey: string; expectedTotalPaise: number };
export type PlaceOrderResult = { orderId: string; number: string; created: boolean; productSlugs: string[] };

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
const orderNumber = () => `APO-${Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")}`;

export async function placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  const db = getDb();
  try {
    return await db.$transaction(
      async (tx) => {
        // Double-submit / retry safety: the same key returns the order it already created.
        const prior = await tx.order.findUnique({ where: { userId_idempotencyKey: { userId: input.userId, idempotencyKey: input.idempotencyKey } }, include: { items: { select: { product: { select: { slug: true } } } } } });
        if (prior) return { orderId: prior.id, number: prior.number, created: false, productSlugs: [] };

        const address = await tx.address.findFirst({ where: { id: input.addressId, userId: input.userId } }); // ownership
        if (!address) throw new CheckoutError("ADDRESS", "Choose one of your saved delivery addresses.");

        // Lock the cart row: concurrent cart edits (other tabs) wait until this order commits.
        await tx.$queryRaw`SELECT id FROM carts WHERE "userId" = ${input.userId} FOR UPDATE`;
        const cart = await tx.cart.findUnique({
          where: { userId: input.userId },
          include: { items: { include: { product: { include: { inventory: true } } } } },
        });
        const items = (cart?.items ?? []).slice().sort((a, b) => a.productId.localeCompare(b.productId)); // fixed lock order: no deadlocks
        if (!cart || items.length === 0) throw new CheckoutError("EMPTY", "Your cart is empty.");

        for (const i of items) {
          if (i.product.status !== "PUBLISHED") throw new CheckoutError("UNAVAILABLE", `${i.product.name} is no longer available. Remove it from your cart to continue.`, { productId: i.productId });
        }
        // Server-side pricing from the database: the browser's idea of the price is only ever compared, never trusted.
        const subtotal = items.reduce((n, i) => n + i.product.pricePaise * i.quantity, 0);
        const t = totals(subtotal);
        if (t.totalPaise !== input.expectedTotalPaise) throw new CheckoutError("PRICE_CHANGED", "Prices or shipping changed since you opened checkout. Review the updated total and place the order again.", { totalPaise: t.totalPaise });

        const number = orderNumber();
        const order = await tx.order.create({
          data: {
            number, userId: input.userId, idempotencyKey: input.idempotencyKey, contactEmail: input.email,
            subtotalPaise: t.subtotalPaise, shippingPaise: t.shippingPaise, taxPaise: t.taxPaise, totalPaise: t.totalPaise,
            shipName: address.fullName, shipPhone: address.phone, shipLine1: address.line1, shipLine2: address.line2, shipLandmark: address.landmark,
            shipCity: address.city, shipState: address.state, shipPincode: address.pincode,
            items: { create: items.map((i) => ({ productId: i.productId, sku: i.product.sku, name: i.product.name, brand: i.product.brand, unitPricePaise: i.product.pricePaise, quantity: i.quantity, lineTotalPaise: i.product.pricePaise * i.quantity })) },
            events: { create: { fromStatus: null, toStatus: "PENDING", actorId: input.userId, actorEmail: input.email, note: "Test order placed" } },
          },
          select: { id: true },
        });

        for (const i of items) {
          // Atomic conditional decrement: succeeds only if enough units remain. Concurrent buyers cannot oversell.
          const rows = await tx.$queryRaw<{ quantity: number }[]>`
            UPDATE inventory_items SET quantity = quantity - ${i.quantity}::int, "updatedAt" = now()
            WHERE "productId" = ${i.productId} AND quantity - ${i.quantity}::int >= reserved
            RETURNING quantity`;
          if (rows.length === 0) {
            const available = Math.max(0, (i.product.inventory?.quantity ?? 0) - (i.product.inventory?.reserved ?? 0));
            throw new CheckoutError("OUT_OF_STOCK", available > 0 ? `Only ${available} of ${i.product.name} left. Lower the quantity in your cart.` : `${i.product.name} just sold out. Remove it from your cart to continue.`, { productId: i.productId });
          }
          await tx.inventoryMovement.create({ data: { productId: i.productId, delta: -i.quantity, quantityAfter: rows[0].quantity, reason: "ORDER", note: number, actorId: input.userId } });
        }

        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
        await tx.$executeRaw`UPDATE carts SET version = version + 1, "updatedAt" = now() WHERE id = ${cart.id}`;
        return { orderId: order.id, number, created: true, productSlugs: items.map((i) => i.product.slug) };
      },
      { maxWait: 15_000, timeout: 20_000 },
    );
  } catch (e) {
    // Two simultaneous submissions with the same key: the loser rolled back and returns the winner's order.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const prior = await db.order.findUnique({ where: { userId_idempotencyKey: { userId: input.userId, idempotencyKey: input.idempotencyKey } } });
      if (prior) return { orderId: prior.id, number: prior.number, created: false, productSlugs: [] };
    }
    throw e;
  }
}

export type TransitionActor = { id: string; email: string; kind: "admin" | "customer" };
export type TransitionError = "NOT_FOUND" | "ILLEGAL" | "CONFLICT" | "FORBIDDEN";
export class TransitionFailure extends Error {
  constructor(public readonly code: TransitionError, message: string) {
    super(message);
  }
}

/**
 * Move an order to a new status. Compare-and-set on the current status (so two staff members cannot both
 * apply conflicting changes), with stock returned to inventory when an order is cancelled.
 */
export async function transitionOrder(orderId: string, to: OrderStatusName, actor: TransitionActor, opts: { ownerId?: string; note?: string } = {}): Promise<{ from: OrderStatusName; productSlugs: string[] }> {
  return getDb().$transaction(
    async (tx) => {
      const order = await tx.order.findFirst({ where: { id: orderId, ...(opts.ownerId ? { userId: opts.ownerId } : {}) }, include: { items: { include: { product: { select: { slug: true } } } } } });
      if (!order) throw new TransitionFailure("NOT_FOUND", "That order does not exist.");
      const from = order.status as OrderStatusName;
      if (!canTransition(from, to)) throw new TransitionFailure("ILLEGAL", `An order that is ${from.toLowerCase()} cannot become ${to.toLowerCase()}.`);
      if (actor.kind === "customer" && !(from === "PENDING" && to === "CANCELLED")) throw new TransitionFailure("FORBIDDEN", "You can only cancel an order that has not started processing.");

      const changed = await tx.order.updateMany({ where: { id: order.id, status: from }, data: { status: to, ...(to === "CANCELLED" ? { cancelledAt: new Date() } : {}) } });
      if (changed.count === 0) throw new TransitionFailure("CONFLICT", "This order was just changed by someone else. Reload to see its current status.");

      if (to === "CANCELLED") {
        for (const i of order.items.slice().sort((a, b) => (a.productId ?? "").localeCompare(b.productId ?? ""))) {
          if (!i.productId) continue;
          const rows = await tx.$queryRaw<{ quantity: number }[]>`
            UPDATE inventory_items SET quantity = quantity + ${i.quantity}::int, "updatedAt" = now() WHERE "productId" = ${i.productId} RETURNING quantity`;
          if (rows[0]) await tx.inventoryMovement.create({ data: { productId: i.productId, delta: i.quantity, quantityAfter: rows[0].quantity, reason: "ORDER_CANCEL", note: order.number, actorId: actor.id } });
        }
      }
      await tx.orderEvent.create({ data: { orderId: order.id, fromStatus: from, toStatus: to, actorId: actor.id, actorEmail: actor.email, note: opts.note ?? (actor.kind === "customer" ? "Cancelled by customer" : null) } });
      if (actor.kind === "admin") {
        await tx.auditLog.create({ data: { id: randomUUID(), actorId: actor.id, actorEmail: actor.email, action: `order.${to.toLowerCase()}`, entity: "order", entityId: order.id, detail: { number: order.number, from, to } } });
      }
      return { from, productSlugs: order.items.flatMap((i) => (i.product ? [i.product.slug] : [])) };
    },
    { maxWait: 15_000, timeout: 20_000 },
  );
}

/** Read helpers (always scoped; callers pass the session user for customer views). */
export const orderInclude = { items: { orderBy: { name: "asc" as const } }, events: { orderBy: { createdAt: "asc" as const } } };
export const getOrderForUser = (userId: string, id: string) => getDb().order.findFirst({ where: { id, userId }, include: orderInclude });
export const listOrdersForUser = (userId: string) => getDb().order.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, include: { items: { select: { name: true, quantity: true } } } });
