import "server-only";

import { getDb } from "@/lib/db";

/** Admin reads go straight to the database (never the storefront cache), so admins always see current data. */
export async function listAdminProducts(opts: { status?: string; low?: boolean; q?: string } = {}) {
  const rows = await getDb().product.findMany({
    where: {
      ...(opts.status && ["DRAFT", "PUBLISHED", "ARCHIVED"].includes(opts.status) ? { status: opts.status as "DRAFT" } : {}),
      ...(opts.q ? { OR: [{ name: { contains: opts.q, mode: "insensitive" as const } }, { sku: { contains: opts.q, mode: "insensitive" as const } }] } : {}),
    },
    orderBy: [{ status: "asc" }, { name: "asc" }],
    include: { category: { select: { name: true } }, inventory: true, images: { orderBy: { position: "asc" }, take: 1 } },
  });
  return opts.low ? rows.filter((r) => r.inventory && r.inventory.quantity - r.inventory.reserved <= r.inventory.lowStockThreshold) : rows;
}

export const getAdminProduct = (id: string) =>
  getDb().product.findUnique({
    where: { id },
    include: { category: true, images: { orderBy: { position: "asc" } }, specs: { orderBy: { position: "asc" } }, inventory: true },
  });

export const listAdminCategories = () =>
  getDb().category.findMany({ orderBy: { sortOrder: "asc" }, include: { _count: { select: { products: true } } } });

export const recentMovements = (productId: string, take = 10) =>
  getDb().inventoryMovement.findMany({ where: { productId }, orderBy: { createdAt: "desc" }, take });

export const recentAudit = (take = 15) => getDb().auditLog.findMany({ orderBy: { createdAt: "desc" }, take });

export async function catalogueStats() {
  const db = getDb();
  const [byStatus, inv] = await Promise.all([
    db.product.groupBy({ by: ["status"], _count: true }),
    db.inventoryItem.findMany({ where: { product: { status: "PUBLISHED" } }, select: { quantity: true, reserved: true, lowStockThreshold: true } }),
  ]);
  const count = (s: string) => byStatus.find((b) => b.status === s)?._count ?? 0;
  const available = (i: { quantity: number; reserved: number }) => i.quantity - i.reserved;
  return {
    published: count("PUBLISHED"), draft: count("DRAFT"), archived: count("ARCHIVED"),
    soldOut: inv.filter((i) => available(i) <= 0).length,
    low: inv.filter((i) => available(i) > 0 && available(i) <= i.lowStockThreshold).length,
    units: inv.reduce((n, i) => n + i.quantity, 0),
  };
}

export async function orderStats() {
  const db = getDb();
  const [byStatus, value] = await Promise.all([
    db.order.groupBy({ by: ["status"], _count: true }),
    db.order.aggregate({ where: { status: { not: "CANCELLED" } }, _sum: { totalPaise: true } }),
  ]);
  const count = (st: string) => byStatus.find((b) => b.status === st)?._count ?? 0;
  return { total: byStatus.reduce((n, b) => n + b._count, 0), pending: count("PENDING"), processing: count("PROCESSING"), valuePaise: value._sum.totalPaise ?? 0 };
}

export const recentOrders = (take = 6) => getDb().order.findMany({ orderBy: { createdAt: "desc" }, take, select: { id: true, number: true, status: true, totalPaise: true, contactEmail: true } });
