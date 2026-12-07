/**
 * Admin domain types.
 * Every admin mutation must be (1) authorised server-side against a role check and
 * (2) recorded in an append-only audit log. The /admin screens in this milestone are a
 * DEMO UI with sample data: no authentication, no persistence.
 */
export type AuditAction =
  | "product.create" | "product.update" | "product.delete"
  | "category.update" | "order.status_change" | "inventory.adjust";

export type AuditLogEntry = {
  id: string;
  at: string;
  actorId: string;
  action: AuditAction;
  entity: { type: "product" | "category" | "order"; id: string };
  /** Before/after values for reversibility and investigation. */
  diff?: Record<string, { from: unknown; to: unknown }>;
  ip?: string;
};
