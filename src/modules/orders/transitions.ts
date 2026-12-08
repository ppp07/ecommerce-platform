export const ORDER_STATUSES = ["PENDING", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"] as const;
export type OrderStatusName = (typeof ORDER_STATUSES)[number];

/** Allowed status changes. DELIVERED and CANCELLED are final. Cancelling returns stock to inventory. */
export const TRANSITIONS: Record<OrderStatusName, readonly OrderStatusName[]> = {
  PENDING: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

export const canTransition = (from: OrderStatusName, to: OrderStatusName) => TRANSITIONS[from].includes(to);
export const isOrderStatus = (v: unknown): v is OrderStatusName => typeof v === "string" && (ORDER_STATUSES as readonly string[]).includes(v);
