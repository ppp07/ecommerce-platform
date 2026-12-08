import { getDb } from "@/lib/db";
import { accountHandle } from "@/lib/security-events";
import type { Severity } from "@/lib/security-events";
import { reportSecurityEvent } from "./emit";
import { countRecent } from "./outbox";

/**
 * Security reporting for commerce and administration. Every function is fail-open (never throws, never changes what
 * the caller returns) and passes only identifiers and counts: no names, addresses, emails or free text.
 */
type Who = { id: string; email: string };

/** Failed checkouts per account that make the next one suspicious. */
export const CHECKOUT_FAILURES_FLAG = 3;
export const CHECKOUT_FAILURE_WINDOW_MS = 10 * 60_000;
/** A first order this large from an account this young is flagged (INR paise). */
export const HIGH_VALUE_PAISE = 50_000_00;
export const NEW_ACCOUNT_MS = 15 * 60_000;

const safe = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
  } catch {
    // reporting must never affect the customer
  }
};

/** Business-rule failures that the UI can legitimately produce (out of stock, price moved) are LOW; repetition is what matters. */
export const reportCheckoutFailed = (user: Who, code: string) =>
  safe(async () => {
    const reason = code.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 40);
    // Count BEFORE reporting this one: events are stored in the background, so the current failure is not in the count yet.
    const prior = await countRecent({ action: "checkout_failed", subject: accountHandle(user.email) }, CHECKOUT_FAILURE_WINDOW_MS);
    await reportSecurityEvent("checkout_failed", { userId: user.id, attemptedEmail: user.email, reason });
    if (prior + 1 >= CHECKOUT_FAILURES_FLAG) {
      await reportSecurityEvent("checkout_flagged", {
        userId: user.id,
        attemptedEmail: user.email,
        reason: "repeated_failures",
        meta: { signals: ["repeated_failures"], failures_in_window: prior + 1, window_minutes: CHECKOUT_FAILURE_WINDOW_MS / 60_000 },
      });
    }
  });

/** Called after an order is created. Flags only the combination of a brand-new account and a large first order. */
export const reportOrderPlaced = (user: Who, orderId: string) =>
  safe(async () => {
    const db = getDb();
    const [account, order, previous] = await Promise.all([
      db.user.findUnique({ where: { id: user.id }, select: { createdAt: true } }),
      db.order.findUnique({ where: { id: orderId }, select: { totalPaise: true, number: true, items: { select: { quantity: true } } } }),
      db.order.count({ where: { userId: user.id, id: { not: orderId } } }),
    ]);
    if (!account || !order || previous > 0) return;
    const ageMs = Date.now() - account.createdAt.getTime();
    if (order.totalPaise < HIGH_VALUE_PAISE || ageMs > NEW_ACCOUNT_MS) return;
    await reportSecurityEvent("checkout_flagged", {
      userId: user.id,
      attemptedEmail: user.email,
      reason: "new_account_high_value",
      meta: {
        signals: ["new_account", "high_value_first_order"],
        order_ref: order.number,
        order_total_minor: order.totalPaise,
        currency: "INR",
        account_age_minutes: Math.max(0, Math.round(ageMs / 60_000)),
        item_count: order.items.reduce((n, i) => n + i.quantity, 0),
      },
    });
  });

/** A quantity the storefront can never send (fractions, negatives, beyond the per-line cap, wrong type). */
export const reportImpossibleQuantity = (user: Who | null, productId: unknown, requested: unknown, maxPerLine: number) =>
  safe(async () => {
    await reportSecurityEvent("inventory_manipulation_attempt", {
      userId: user?.id,
      attemptedEmail: user?.email,
      reason: "impossible_quantity",
      meta: {
        sku: typeof productId === "string" ? productId.slice(0, 64) : undefined,
        requested_quantity: typeof requested === "number" && Number.isFinite(requested) ? requested : undefined,
        max_per_line: maxPerLine,
      },
    });
  });

export const reportOrderTransitionRejected = (user: Who, kind: "customer" | "admin", orderId: string, to: string, code: string) =>
  safe(async () => {
    await reportSecurityEvent("order_transition_rejected", {
      userId: user.id,
      attemptedEmail: user.email,
      reason: code.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 40),
      // A customer asking for a state change only staff may make is the case worth more attention.
      severity: kind === "customer" && code === "FORBIDDEN" ? "medium" : undefined,
      meta: { order_ref: orderId.slice(0, 64), to_status: to, actor_kind: kind },
    });
  });

/** Emitted only AFTER the change (and its audit row) committed, so a rolled-back change never reports. */
export const reportAdminAction = (actor: Who & { role?: string }, auditAction: string, entity: string, entityId: string | null, severity?: Extract<Severity, "low" | "medium" | "high">) =>
  safe(async () => {
    await reportSecurityEvent("admin_action", {
      userId: actor.id,
      attemptedEmail: actor.email,
      severity,
      meta: { audit_action: auditAction, entity, entity_ref: entityId ?? undefined, actor_role: actor.role },
    });
  });
