import { getDb } from "@/lib/db";
import { reportSecurityEvent } from "./emit";

/**
 * Called when a customer asked for an order or address that is NOT theirs (the lookup is already scoped by owner, so
 * the customer just sees "not found"). If the id exists under another account that is an access attempt worth
 * reporting; a genuinely missing id (stale link, typo) is not. Fail-open; the caller's response is unchanged.
 */
export async function reportIfForeign(user: { id: string; email: string }, resource: "order" | "address", id: unknown): Promise<void> {
  try {
    if (typeof id !== "string" || id.length === 0 || id.length > 64) return;
    const db = getDb();
    const row = resource === "order" ? await db.order.findUnique({ where: { id }, select: { userId: true } }) : await db.address.findUnique({ where: { id }, select: { userId: true } });
    if (!row || row.userId === user.id) return;
    await reportSecurityEvent("customer_resource_access_denied", { userId: user.id, attemptedEmail: user.email, reason: "not_owner", meta: { resource, owner_differs: true } });
  } catch {
    // never affect the response
  }
}
