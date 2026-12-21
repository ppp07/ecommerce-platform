"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath, updateTag } from "next/cache";

import { Prisma } from "@/generated/prisma/client";
import { AuthError, assertPermission, type SessionUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { reportAdminAction } from "@/lib/soc/domain";
import { applyAccountStatus } from "./account-status";
import { getCollection } from "@/lib/collections";
import type { Permission } from "@/lib/permissions";
import { CATALOGUE_TAG } from "@/modules/catalog/repository";
import { writeAudit } from "./audit";
import { categorySchema, inventoryAdjustSchema, inventorySetSchema, parseImages, parseSpecs, productSchema, thresholdSchema } from "./schemas";

/**
 * Admin Server Actions. Every action: (1) authorizes on the server, (2) validates all input with zod,
 * (3) writes the change and its audit record in ONE transaction, (4) refreshes the storefront cache.
 * The browser is never trusted: prices, quantities, statuses and ids are all re-checked here.
 */
export type ActionResult =
  | { ok: true; message: string; id?: string }
  | { ok: false; error: string; fields?: Record<string, string> };

const fail = (error: string, fields?: Record<string, string>): ActionResult => ({ ok: false, error, fields });

async function authorize(permission: Permission): Promise<SessionUser | ActionResult> {
  try {
    return await assertPermission(permission);
  } catch (e) {
    if (e instanceof AuthError) return fail(e.code === "UNAUTHENTICATED" ? "Sign in again to continue." : "You do not have permission to do that.");
    throw e;
  }
}
const isResult = (v: SessionUser | ActionResult): v is ActionResult => "ok" in v;

function refreshStorefront() {
  updateTag(CATALOGUE_TAG); // read-your-own-writes for the admin who just saved
  revalidatePath("/", "layout"); // static storefront pages
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const flat = (issues: { path: PropertyKey[]; message: string }[]) => {
  const fields: Record<string, string> = {};
  for (const i of issues) fields[String(i.path[0] ?? "form")] ??= i.message;
  return fields;
};

function parseProduct(fd: FormData) {
  const parsed = productSchema.safeParse({
    name: str(fd, "name"), slug: str(fd, "slug"), sku: str(fd, "sku"), brand: str(fd, "brand"),
    categoryId: str(fd, "categoryId"), tagline: str(fd, "tagline"), description: str(fd, "description"),
    highlights: str(fd, "highlights"), price: str(fd, "price"), compareAt: str(fd, "compareAt"),
    isNew: fd.get("isNew") === "on", bestseller: fd.get("bestseller") === "on",
    specs: str(fd, "specs"), images: str(fd, "images"),
  });
  if (!parsed.success) return { error: fail("Fix the highlighted fields.", flat(parsed.error.issues)) };
  const images = parseImages(parsed.data.images);
  if ("error" in images) return { error: fail(images.error, { images: images.error }) };
  return { data: parsed.data, images, specs: parseSpecs(parsed.data.specs) };
}

function uniqueMessage(e: unknown): ActionResult | null {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
    const target = `${JSON.stringify(e.meta ?? {})} ${e.message}`.toLowerCase(); // driver adapters report the constraint in different places
    const field = target.includes("sku") ? "sku" : target.includes("slug") ? "slug" : "form";
    return fail(`That ${field === "form" ? "value" : field} is already in use.`, { [field]: `That ${field} is already in use.` });
  }
  return null;
}

export async function createProduct(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const actor = await authorize("product:write");
  if (isResult(actor)) return actor;
  const p = parseProduct(fd);
  if (p.error) return p.error;
  const qty = inventorySetSchema.shape.quantity.safeParse(str(fd, "quantity") || "0");
  if (!qty.success) return fail("Fix the highlighted fields.", { quantity: qty.error.issues[0].message });
  const threshold = thresholdSchema.shape.lowStockThreshold.safeParse(str(fd, "lowStockThreshold") || "5");
  if (!threshold.success) return fail("Fix the highlighted fields.", { lowStockThreshold: "Enter a whole number from 0 to 10,000." });

  const db = getDb();
  const category = await db.category.findUnique({ where: { id: p.data.categoryId }, select: { slug: true } });
  if (!category) return fail("Fix the highlighted fields.", { categoryId: "Choose a category." });
  const id = `prod_${randomUUID().replace(/-/g, "").slice(0, 10)}`;
  const art = getCollection(category.slug);
  try {
    await db.$transaction(async (tx) => {
      await tx.product.create({
        data: {
          id, slug: p.data.slug, sku: p.data.sku, name: p.data.name, brand: p.data.brand, categoryId: p.data.categoryId,
          tagline: p.data.tagline, description: p.data.description, highlights: p.data.highlights,
          pricePaise: p.data.price, compareAtPaise: p.data.compareAt, isNew: p.data.isNew, bestseller: p.data.bestseller,
          isDemo: true, status: "DRAFT", artKind: art?.art ?? "headphones", artAccent: art?.accent ?? "#e56a4c", artTone: "ink", artTile: art?.tile ?? "var(--color-lime)",
          listedAt: new Date(),
          images: { create: p.images.map((im, position) => ({ ...im, position, kind: "RENDER" as const })) },
          specs: { create: p.specs.map((s, position) => ({ ...s, position })) },
          inventory: { create: { quantity: qty.data, lowStockThreshold: threshold.data } },
        },
      });
      if (qty.data > 0) await tx.inventoryMovement.create({ data: { productId: id, delta: qty.data, quantityAfter: qty.data, reason: "ADMIN_SET", note: "Initial stock", actorId: actor.id } });
      await writeAudit(tx, actor, "product.create", "product", id, { sku: p.data.sku, pricePaise: p.data.price, status: "DRAFT" });
    });
  } catch (e) {
    const u = uniqueMessage(e);
    if (u) return u;
    throw e;
  }
  refreshStorefront();
  await reportAdminAction(actor, "product.create", "product", id);
  return { ok: true, message: "Product created as a draft. Publish it when it is ready.", id };
}

export async function updateProduct(productId: string, _prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const actor = await authorize("product:write");
  if (isResult(actor)) return actor;
  const p = parseProduct(fd);
  if (p.error) return p.error;
  const db = getDb();
  const existing = await db.product.findUnique({ where: { id: String(productId) }, select: { id: true, status: true } });
  if (!existing) return fail("That product no longer exists.");
  if (!(await db.category.findUnique({ where: { id: p.data.categoryId }, select: { id: true } }))) return fail("Fix the highlighted fields.", { categoryId: "Choose a category." });
  if (existing.status === "PUBLISHED" && p.images.length === 0) return fail("A published product needs at least one image. Unpublish it first or keep an image.", { images: "Keep at least one image." });
  try {
    await db.$transaction(async (tx) => {
      await tx.product.update({
        where: { id: existing.id },
        data: {
          slug: p.data.slug, sku: p.data.sku, name: p.data.name, brand: p.data.brand, categoryId: p.data.categoryId,
          tagline: p.data.tagline, description: p.data.description, highlights: p.data.highlights,
          pricePaise: p.data.price, compareAtPaise: p.data.compareAt, isNew: p.data.isNew, bestseller: p.data.bestseller,
        },
      });
      await tx.productImage.deleteMany({ where: { productId: existing.id } });
      await tx.productImage.createMany({ data: p.images.map((im, position) => ({ ...im, productId: existing.id, position, kind: "RENDER" as const })) });
      await tx.productSpec.deleteMany({ where: { productId: existing.id } });
      await tx.productSpec.createMany({ data: p.specs.map((s, position) => ({ ...s, productId: existing.id, position })) });
      await writeAudit(tx, actor, "product.update", "product", existing.id, { sku: p.data.sku, pricePaise: p.data.price });
    });
  } catch (e) {
    const u = uniqueMessage(e);
    if (u) return u;
    throw e;
  }
  refreshStorefront();
  await reportAdminAction(actor, "product.update", "product", existing.id);
  return { ok: true, message: "Product saved.", id: existing.id };
}

export async function setProductStatus(productId: string, status: "DRAFT" | "PUBLISHED" | "ARCHIVED"): Promise<ActionResult> {
  if (!["DRAFT", "PUBLISHED", "ARCHIVED"].includes(status)) return fail("Unknown status.");
  const actor = await authorize(status === "ARCHIVED" ? "product:archive" : "product:publish");
  if (isResult(actor)) return actor;
  const db = getDb();
  const product = await db.product.findUnique({ where: { id: String(productId) }, include: { images: { select: { id: true } }, inventory: true } });
  if (!product) return fail("That product no longer exists.");
  if (product.status === status) return { ok: true, message: "No change." };
  if (status === "PUBLISHED") {
    if (product.images.length === 0) return fail("Add at least one image before publishing.");
    if (!product.inventory) return fail("Set up stock before publishing.");
  }
  await db.$transaction(async (tx) => {
    await tx.product.update({ where: { id: product.id }, data: { status } });
    await writeAudit(tx, actor, `product.${status.toLowerCase()}`, "product", product.id, { from: product.status, to: status });
  });
  refreshStorefront();
  await reportAdminAction(actor, `product.${status.toLowerCase()}`, "product", product.id, status === "ARCHIVED" ? "medium" : undefined);
  return { ok: true, message: status === "PUBLISHED" ? "Published to the storefront." : status === "ARCHIVED" ? "Archived. It is hidden from the storefront and kept for order history." : "Moved back to draft." };
}

export async function saveCategory(categoryId: string | null, _prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const actor = await authorize("category:write");
  if (isResult(actor)) return actor;
  const parsed = categorySchema.safeParse({ name: str(fd, "name"), slug: str(fd, "slug"), blurb: str(fd, "blurb"), sortOrder: str(fd, "sortOrder") || "0" });
  if (!parsed.success) return fail("Fix the highlighted fields.", flat(parsed.error.issues));
  const db = getDb();
  try {
    await db.$transaction(async (tx) => {
      if (categoryId) {
        // Slugs are public URLs and products reference the id; the slug of a category that has products is locked.
        const current = await tx.category.findUniqueOrThrow({ where: { id: categoryId }, include: { _count: { select: { products: true } } } });
        const slug = current._count.products > 0 ? current.slug : parsed.data.slug;
        await tx.category.update({ where: { id: categoryId }, data: { ...parsed.data, slug } });
        await writeAudit(tx, actor, "category.update", "category", categoryId, { name: parsed.data.name });
      } else {
        const created = await tx.category.create({ data: parsed.data });
        await writeAudit(tx, actor, "category.create", "category", created.id, { name: parsed.data.name });
      }
    });
  } catch (e) {
    const u = uniqueMessage(e);
    if (u) return u;
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") return fail("That category no longer exists.");
    throw e;
  }
  refreshStorefront();
  await reportAdminAction(actor, categoryId ? "category.update" : "category.create", "category", categoryId);
  return { ok: true, message: "Category saved." };
}

/** Set stock to an absolute number. Compare-and-set against the quantity the admin was looking at. */
export async function setInventory(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const actor = await authorize("inventory:adjust");
  if (isResult(actor)) return actor;
  const parsed = inventorySetSchema.safeParse({ productId: str(fd, "productId"), expected: str(fd, "expected"), quantity: str(fd, "quantity"), note: str(fd, "note") || undefined });
  if (!parsed.success) return fail(parsed.error.issues[0].message, flat(parsed.error.issues));
  const { productId, expected, quantity, note } = parsed.data;
  const db = getDb();
  const result = await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ quantity: number }[]>`
      UPDATE inventory_items SET quantity = ${quantity}::int, "updatedAt" = now()
      WHERE "productId" = ${productId} AND quantity = ${expected}::int AND reserved <= ${quantity}::int
      RETURNING quantity`;
    if (rows.length === 0) return null;
    await tx.inventoryMovement.create({ data: { productId, delta: quantity - expected, quantityAfter: quantity, reason: "ADMIN_SET", note, actorId: actor.id } });
    await writeAudit(tx, actor, "inventory.set", "product", productId, { from: expected, to: quantity });
    return rows[0].quantity;
  });
  if (result === null) {
    const cur = await db.inventoryItem.findUnique({ where: { productId } });
    if (!cur) return fail("That product has no stock record.");
    if (cur.quantity !== expected) return fail(`Stock changed while you were editing (now ${cur.quantity}). Review and try again.`, { quantity: "Stock changed." });
    return fail(`${cur.reserved} units are reserved by open orders, so stock cannot go below ${cur.reserved}.`, { quantity: "Below reserved units." });
  }
  refreshStorefront();
  await reportAdminAction(actor, "inventory.set", "product", productId, quantity < expected ? "medium" : undefined);
  return { ok: true, message: `Stock set to ${quantity}.` };
}

/** Add or remove units atomically (a single UPDATE; safe under concurrent sales and other admins). */
export async function adjustInventory(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const actor = await authorize("inventory:adjust");
  if (isResult(actor)) return actor;
  const parsed = inventoryAdjustSchema.safeParse({ productId: str(fd, "productId"), delta: str(fd, "delta"), note: str(fd, "note") || undefined });
  if (!parsed.success) return fail(parsed.error.issues[0].message, flat(parsed.error.issues));
  const { productId, delta, note } = parsed.data;
  const db = getDb();
  const after = await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ quantity: number }[]>`
      UPDATE inventory_items SET quantity = quantity + ${delta}::int, "updatedAt" = now()
      WHERE "productId" = ${productId} AND quantity + ${delta}::int >= reserved
      RETURNING quantity`;
    if (rows.length === 0) return null;
    await tx.inventoryMovement.create({ data: { productId, delta, quantityAfter: rows[0].quantity, reason: "ADMIN_ADJUST", note, actorId: actor.id } });
    await writeAudit(tx, actor, "inventory.adjust", "product", productId, { delta, after: rows[0].quantity });
    return rows[0].quantity;
  });
  if (after === null) return fail("Not enough stock to remove that many units (or the product has no stock record).");
  refreshStorefront();
  await reportAdminAction(actor, "inventory.adjust", "product", productId, delta < 0 ? "medium" : undefined);
  return { ok: true, message: `Stock is now ${after}.` };
}

export async function setLowStockThreshold(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const actor = await authorize("inventory:adjust");
  if (isResult(actor)) return actor;
  const parsed = thresholdSchema.safeParse({ productId: str(fd, "productId"), lowStockThreshold: str(fd, "lowStockThreshold") });
  if (!parsed.success) return fail("Enter a whole number from 0 to 10,000.");
  const db = getDb();
  await db.$transaction(async (tx) => {
    await tx.inventoryItem.update({ where: { productId: parsed.data.productId }, data: { lowStockThreshold: parsed.data.lowStockThreshold } });
    await writeAudit(tx, actor, "inventory.threshold", "product", parsed.data.productId, { threshold: parsed.data.lowStockThreshold });
  });
  await reportAdminAction(actor, "inventory.threshold", "product", parsed.data.productId);
  return { ok: true, message: "Low-stock threshold saved." };
}

/** Disable or re-enable an account (ADMIN only). Revokes the account's sessions immediately when disabling. */
export async function setAccountStatus(userId: unknown, status: unknown, reason?: unknown): Promise<ActionResult> {
  const actor = await authorize("user:disable");
  if (isResult(actor)) return actor;
  if (typeof userId !== "string" || userId.length === 0 || userId.length > 64) return fail("Unknown account.");
  if (status !== "ACTIVE" && status !== "DISABLED") return fail("Unknown status.");
  const result = await getDb().$transaction((tx) => applyAccountStatus(tx, actor, userId, status, typeof reason === "string" ? reason : null));
  if (!result.ok) return fail(result.error);
  if (!result.changed) return { ok: true, message: "No change.", id: userId };
  await reportAdminAction(actor, status === "DISABLED" ? "user.disable" : "user.enable", "user", userId, result.role === "CUSTOMER" ? "medium" : "high");
  return { ok: true, message: status === "DISABLED" ? "Account disabled. Its sessions were ended." : "Account re-enabled. They can sign in again.", id: userId };
}
