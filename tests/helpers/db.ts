import { PrismaPg } from "@prisma/adapter-pg";

import { assertSafeBranch } from "../../scripts/db/guard";
import { PrismaClient } from "../../src/generated/prisma/client";

try {
  process.loadEnvFile(".env.local");
} catch {
  /* env may come from CI */
}

/** Every test account uses this domain, so cleanup can never touch a real user. */
export const TEST_DOMAIN = "aporia-test.example";

let client: PrismaClient | undefined;
export function testDb(): PrismaClient {
  if (!client) {
    assertSafeBranch(); // dev branch or a local Postgres only
    client = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL!, max: 3 }) });
  }
  return client;
}

export const uniqueEmail = (tag = "u") => `${tag}-p${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}@${TEST_DOMAIN}`;

/** Random private IP so each test gets its own rate-limit bucket (the app reads x-forwarded-for). */
export const testSku = () => `TST-${process.pid}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

export const randomIp = () => `10.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`;

/**
 * Removes ONLY test accounts (emails at TEST_DOMAIN) and everything they own. Orders are restocked first,
 * so inventory on the dev branch is exactly what it was before the test ran.
 */
export async function cleanupTestData(opts: { all?: boolean } = {}): Promise<void> {
  const db = testDb();
  // Only this worker's accounts (pid in the address) plus stale ones from crashed runs (older than 1 hour),
  // so parallel workers never delete each other's in-flight users.
  const stale = new Date(Date.now() - 3_600_000);
  const users = await db.user.findMany({
    where: { email: { endsWith: `@${TEST_DOMAIN}` }, ...(opts.all ? {} : { OR: [{ email: { contains: `-p${process.pid}-` } }, { createdAt: { lt: stale } }] }) },
    select: { id: true },
  });
  // Products created by tests carry a SKU of the form TST-<pid>-...; they cascade to images, specs, stock, movements.
  const mine = opts.all ? {} : { OR: [{ sku: { startsWith: `TST-${process.pid}-` } }, { createdAt: { lt: stale } }] };
  await db.product.deleteMany({ where: { sku: { startsWith: "TST-" }, ...mine } });
  await db.category.deleteMany({ where: { slug: { startsWith: opts.all ? "tst-" : `tst-${process.pid}-` }, products: { none: {} } } });
  await db.auditLog.deleteMany({ where: { actorEmail: { endsWith: `@${TEST_DOMAIN}` }, ...(opts.all ? {} : { OR: [{ actorEmail: { contains: `-p${process.pid}-` } }, { createdAt: { lt: stale } }] }) } });
  // Security-event outbox rows written by tests (environment label "test"): same rule, own rows or stale ones.
  await db.securityEventOutbox.deleteMany({ where: { environment: "test", ...(opts.all ? {} : { createdAt: { lt: stale } }) } });
  const ids = users.map((u) => u.id);
  if (ids.length === 0) return;
  await cleanupOrders(ids);
  await db.verification.deleteMany({ where: { identifier: { startsWith: "aporia:verify-email:" }, value: { in: ids } } }); // not linked by a foreign key
  await db.user.deleteMany({ where: { id: { in: ids } } });
}

/**
 * Deletes test users' orders. Orders that still hold stock (not cancelled) are restocked first, so inventory on
 * the dev branch is exactly what it was before the test ran. Only orders of the given (test) users are touched.
 */
export async function cleanupOrders(userIds: string[]): Promise<void> {
  const db = testDb();
  const orders = await db.order.findMany({ where: { userId: { in: userIds } }, include: { items: true } });
  for (const o of orders) {
    if (o.status !== "CANCELLED") {
      for (const i of o.items) {
        if (i.productId) await db.inventoryItem.updateMany({ where: { productId: i.productId }, data: { quantity: { increment: i.quantity } } });
      }
    }
  }
  await db.order.deleteMany({ where: { userId: { in: userIds } } });
  // Restocking by hand leaves ledger rows from the test's own orders: remove those for test actors only.
  await db.inventoryMovement.deleteMany({ where: { actorId: { in: userIds } } });
}
