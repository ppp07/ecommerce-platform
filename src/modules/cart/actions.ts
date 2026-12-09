"use server";

import { z } from "zod";

import { AuthError, assertUser } from "@/lib/auth/session";
import { MAX_WISHLIST, listWishlist, mergeWishlist, setWishlisted } from "@/modules/wishlist/server";
import { cartAdd, cartClear, cartMerge, cartRemove, cartSetQty, getCartSnapshot, type CartSnapshot } from "./server";
import { getCurrentUser } from "@/lib/auth/session";
import { reportImpossibleQuantity } from "@/lib/soc/domain";
import { MAX_QTY_PER_LINE } from "./types";

/**
 * Cart and wishlist Server Actions. The user id ALWAYS comes from the verified session, never from the
 * request, so a customer can only ever read or change their own cart and wishlist.
 */
export type CartResult = { ok: true; cart: CartSnapshot } | { ok: false; error: string };
export type WishlistResult = { ok: true; ids: string[] } | { ok: false; error: string };

const productId = z.string().min(1).max(64);
const qty = z.number().int().min(0).max(MAX_QTY_PER_LINE);

async function run<T extends { ok: true }>(fn: (userId: string) => Promise<T>): Promise<T | { ok: false; error: string }> {
  try {
    const user = await assertUser();
    return await fn(user.id);
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: "Sign in to use your saved cart." };
    throw e;
  }
}

const bad = { ok: false as const, error: "That request was not valid." };

/** The storefront only ever sends whole numbers within the per-line cap, so anything else is a hand-made request. */
async function impossible(productId: unknown, requested: unknown) {
  if (typeof requested === "number" || typeof requested === "string") {
    const user = await getCurrentUser().catch(() => null);
    await reportImpossibleQuantity(user, productId, typeof requested === "number" ? requested : Number(requested), MAX_QTY_PER_LINE);
  }
  return bad;
}

export const fetchCart = async (): Promise<CartResult> => run(async (u) => ({ ok: true as const, cart: await getCartSnapshot(u) }));

export async function addToCart(id: unknown, n: unknown): Promise<CartResult> {
  const p = productId.safeParse(id), q = qty.safeParse(n);
  if (!q.success || q.data < 1) return impossible(id, n);
  if (!p.success) return bad;
  return run(async (u) => ({ ok: true as const, cart: await cartAdd(u, p.data, q.data) }));
}

export async function setCartQty(id: unknown, n: unknown): Promise<CartResult> {
  const p = productId.safeParse(id), q = qty.safeParse(n);
  if (!q.success) return impossible(id, n);
  if (!p.success) return bad;
  return run(async (u) => ({ ok: true as const, cart: await cartSetQty(u, p.data, q.data) }));
}

export async function removeFromCart(id: unknown): Promise<CartResult> {
  const p = productId.safeParse(id);
  if (!p.success) return bad;
  return run(async (u) => ({ ok: true as const, cart: await cartRemove(u, p.data) }));
}

export const clearCart = async (): Promise<CartResult> => run(async (u) => ({ ok: true as const, cart: await cartClear(u) }));

const guestLines = z.array(z.object({ productId, qty: z.number().int().min(1).max(MAX_QTY_PER_LINE) })).max(50);
const guestIds = z.array(productId).max(MAX_WISHLIST);

/** Called once after sign-in: merges the device's guest cart and wishlist into the account, returns both. */
export async function syncAfterSignIn(cart: unknown, wishlist: unknown): Promise<{ ok: true; cart: CartSnapshot; wishlist: string[] } | { ok: false; error: string }> {
  const c = guestLines.safeParse(cart), w = guestIds.safeParse(wishlist);
  if (!c.success || !w.success) return bad;
  return run(async (u) => ({
    ok: true as const,
    cart: c.data.length ? await cartMerge(u, c.data) : await getCartSnapshot(u),
    wishlist: w.data.length ? await mergeWishlist(u, w.data) : await listWishlist(u),
  }));
}

export const fetchWishlist = async (): Promise<WishlistResult> => run(async (u) => ({ ok: true as const, ids: await listWishlist(u) }));

export async function setWishlist(id: unknown, wanted: unknown): Promise<WishlistResult> {
  const p = productId.safeParse(id);
  if (!p.success || typeof wanted !== "boolean") return bad;
  return run(async (u) => ({ ok: true as const, ids: await setWishlisted(u, p.data, wanted) }));
}
