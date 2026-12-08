import { products as seedProducts } from "@/modules/catalog/products";
import type { Address, FulfilmentStatus, Order, OrderLineSnapshot, PaymentStatus } from "./types";

/** SAMPLE DATA for the demo account and admin screens. These orders do not exist anywhere. */
const addr = (name: string, city: string, state: string, pincode: string): Address => ({ name, line1: "Sample address", city, state, pincode });

function line(slug: string, qty: number): OrderLineSnapshot {
  // Sample orders are fixed to the seed snapshot (they are fake and not read from the database).
  const p = seedProducts.find((x) => x.id === slug)!;
  return { productId: p.id, sku: p.sku, name: p.name, brand: p.brand, unitPricePaise: p.pricePaise, qty };
}

function make(n: number, customerId: string, placedAt: string, status: FulfilmentStatus, paymentStatus: PaymentStatus, lines: OrderLineSnapshot[], a: Address): Order {
  const subtotal = lines.reduce((s, l) => s + l.unitPricePaise * l.qty, 0);
  const shipping = subtotal >= 99900 ? 0 : 7900;
  const tax = Math.round(subtotal * 0.18 - (subtotal * 0.18) / 1.18); // GST included in price
  return {
    id: `ord_${String(n).padStart(4, "0")}`,
    number: `APO-${10240 + n}`,
    customerId, placedAt, status, paymentStatus, lines,
    subtotalPaise: subtotal, shippingPaise: shipping, taxPaise: tax, totalPaise: subtotal + shipping,
    shippingAddress: a,
    payment: paymentStatus === "unpaid" ? undefined : { provider: "razorpay", providerOrderId: `order_demo_${n}` },
  };
}

export const demoOrders: Order[] = [
  make(1, "cus_001", "2026-11-28", "delivered", "paid", [line("prod_001", 1), line("prod_022", 1)], addr("Aarav Mehta", "Pune", "Maharashtra", "411001")),
  make(2, "cus_001", "2026-12-02", "shipped", "paid", [line("prod_011", 1)], addr("Aarav Mehta", "Pune", "Maharashtra", "411001")),
  make(3, "cus_002", "2026-12-03", "processing", "paid", [line("prod_016", 1), line("prod_018", 1)], addr("Diya Nair", "Kochi", "Kerala", "682001")),
  make(4, "cus_003", "2026-12-04", "pending", "unpaid", [line("prod_007", 2)], addr("Kabir Sethi", "Delhi", "Delhi", "110001")),
  make(5, "cus_004", "2026-11-19", "cancelled", "refunded", [line("prod_004", 1)], addr("Ira Bose", "Kolkata", "West Bengal", "700001")),
  make(6, "cus_002", "2026-12-05", "processing", "failed", [line("prod_017", 1)], addr("Diya Nair", "Kochi", "Kerala", "682001")),
];
export const getDemoOrder = (id: string) => demoOrders.find((o) => o.id === id);
