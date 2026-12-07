/**
 * Order types for the future database. Key requirements:
 *  - an order stores SNAPSHOTS of each line (name, sku, unit price, tax) so later catalogue edits
 *    never change history;
 *  - payment status is tracked separately from fulfilment status; Razorpay ids are stored for
 *    reconciliation (test mode until launch);
 *  - orders belong to a customer and persist in their order history.
 */
export type FulfilmentStatus = "pending" | "processing" | "shipped" | "delivered" | "cancelled" | "returned";
export type PaymentStatus = "unpaid" | "authorized" | "paid" | "failed" | "refunded" | "partially_refunded";

export type OrderLineSnapshot = {
  productId: string;
  sku: string;
  name: string;
  brand: string;
  unitPricePaise: number;
  qty: number;
};

export type Address = {
  name: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  phone?: string;
};

export type Order = {
  id: string;
  number: string;
  customerId: string;
  placedAt: string;
  status: FulfilmentStatus;
  paymentStatus: PaymentStatus;
  lines: OrderLineSnapshot[];
  subtotalPaise: number;
  shippingPaise: number;
  taxPaise: number;
  totalPaise: number;
  shippingAddress: Address;
  payment?: { provider: "razorpay"; providerOrderId?: string; providerPaymentId?: string };
};
