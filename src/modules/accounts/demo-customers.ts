import { demoOrders } from "@/modules/orders/demo-orders";
import type { Customer } from "./types";

/** SAMPLE DATA. Fictional people; no real customer data. */
export const demoCustomers: Customer[] = [
  { id: "cus_001", name: "Aarav Mehta", email: "aarav@example.com", role: "customer", createdAt: "2026-06-04" },
  { id: "cus_002", name: "Diya Nair", email: "diya@example.com", role: "customer", createdAt: "2026-08-19" },
  { id: "cus_003", name: "Kabir Sethi", email: "kabir@example.com", role: "customer", createdAt: "2026-10-02" },
  { id: "cus_004", name: "Ira Bose", email: "ira@example.com", role: "customer", createdAt: "2026-10-27" },
];
export const DEMO_ACCOUNT = demoCustomers[0];
export const ordersFor = (customerId: string) => demoOrders.filter((o) => o.customerId === customerId);
export const spendFor = (customerId: string) => ordersFor(customerId).filter((o) => o.paymentStatus === "paid").reduce((s, o) => s + o.totalPaise, 0);
