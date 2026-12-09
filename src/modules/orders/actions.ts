"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { AuthError, assertPermission, assertUser, assertVerifiedUser } from "@/lib/auth/session";
import { reportAdminAction, reportCheckoutFailed, reportOrderPlaced, reportOrderTransitionRejected } from "@/lib/soc/domain";
import { reportIfForeign } from "@/lib/soc/ownership";
import { CATALOGUE_TAG } from "@/modules/catalog/repository";
import { CheckoutError, TransitionFailure, placeOrder, transitionOrder } from "./server";
import { isOrderStatus } from "./transitions";

/** Order Server Actions. The customer is always the verified session user; ids from the browser are only ever looked up under that user. */
export type OrderActionResult = { ok: true; message: string } | { ok: false; error: string; code?: string; totalPaise?: number };

function refreshStock(slugs: string[]) {
  updateTag(CATALOGUE_TAG); // storefront stock reflects the sale / cancellation immediately
  revalidatePath("/shop");
  for (const s of slugs) revalidatePath(`/products/${s}`);
}

const placeSchema = z.object({
  addressId: z.string().min(1).max(64),
  idempotencyKey: z.string().min(16).max(64).regex(/^[A-Za-z0-9-]+$/),
  expectedTotalPaise: z.coerce.number().int().min(0).max(100_000_000_00),
});

export async function placeOrderAction(_prev: OrderActionResult | null, fd: FormData): Promise<OrderActionResult> {
  let user;
  try {
    user = await assertVerifiedUser();
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.code === "UNVERIFIED" ? "Verify your email before placing an order." : "Sign in to place an order.", code: e.code };
    throw e;
  }
  const parsed = placeSchema.safeParse({ addressId: fd.get("addressId"), idempotencyKey: fd.get("idempotencyKey"), expectedTotalPaise: fd.get("expectedTotalPaise") });
  if (!parsed.success) {
    await reportCheckoutFailed(user, "invalid_input");
    return { ok: false, error: "Choose a delivery address and try again.", code: "ADDRESS" };
  }

  let orderId: string;
  try {
    const res = await placeOrder({ userId: user.id, email: user.email, ...parsed.data });
    orderId = res.orderId;
    if (res.created) refreshStock(res.productSlugs);
  } catch (e) {
    if (e instanceof CheckoutError) {
      await reportCheckoutFailed(user, e.code);
      if (e.code === "ADDRESS") await reportIfForeign(user, "address", parsed.data.addressId);
    }
    if (e instanceof CheckoutError) return { ok: false, error: e.message, code: e.code, totalPaise: typeof e.detail?.totalPaise === "number" ? e.detail.totalPaise : undefined };
    throw e;
  }
  await reportOrderPlaced(user, orderId);
  revalidatePath("/account/orders");
  redirect(`/checkout/confirmation/${orderId}`);
}

export async function cancelMyOrder(orderId: unknown): Promise<OrderActionResult> {
  if (typeof orderId !== "string" || !orderId) return { ok: false, error: "That order does not exist." };
  let user: Awaited<ReturnType<typeof assertUser>> | undefined;
  try {
    user = await assertUser();
    const res = await transitionOrder(orderId, "CANCELLED", { id: user.id, email: user.email, kind: "customer" }, { ownerId: user.id });
    refreshStock(res.productSlugs);
    revalidatePath("/account/orders");
    return { ok: true, message: "Order cancelled. The items are back in stock." };
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: "Sign in again to continue." };
    if (e instanceof TransitionFailure) {
      if (user && e.code === "NOT_FOUND") await reportIfForeign(user, "order", orderId);
      else if (user && e.code !== "CONFLICT") await reportOrderTransitionRejected(user, "customer", orderId, "CANCELLED", e.code);
      return { ok: false, error: e.message, code: e.code };
    }
    throw e;
  }
}

/** Staff status change (order:update). */
export async function updateOrderStatus(orderId: unknown, to: unknown): Promise<OrderActionResult> {
  if (typeof orderId !== "string" || !orderId || !isOrderStatus(to)) return { ok: false, error: "That request was not valid." };
  let actor: Awaited<ReturnType<typeof assertPermission>> | undefined;
  try {
    actor = await assertPermission("order:update");
    const res = await transitionOrder(orderId, to, { id: actor.id, email: actor.email, kind: "admin" });
    await reportAdminAction(actor, `order.${to.toLowerCase()}`, "order", orderId, to === "CANCELLED" ? "medium" : undefined);
    if (to === "CANCELLED") refreshStock(res.productSlugs);
    revalidatePath("/admin/orders");
    revalidatePath(`/admin/orders/${orderId}`);
    revalidatePath("/account/orders");
    return { ok: true, message: `Order marked ${to.toLowerCase()}.` };
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.code === "UNAUTHENTICATED" ? "Sign in again to continue." : "You do not have permission to do that." };
    if (e instanceof TransitionFailure) {
      if (actor && e.code !== "CONFLICT" && e.code !== "NOT_FOUND") await reportOrderTransitionRejected(actor, "admin", orderId, to, e.code);
      return { ok: false, error: e.message, code: e.code };
    }
    throw e;
  }
}
