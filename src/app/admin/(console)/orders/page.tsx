import Link from "next/link";

import { PaymentBadge, StatusBadge } from "@/components/account/order-ui";
import { AdminHeader, TableWrap, Td, Th } from "@/components/admin/ui";
import { requirePermissionPage } from "@/lib/auth/session";
import { Price } from "@/components/store/price";
import { demoCustomers } from "@/modules/accounts/demo-customers";
import { demoOrders } from "@/modules/orders/demo-orders";

export const metadata = { title: "Orders" };
const fmt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

export default async function AdminOrders() {
  await requirePermissionPage("order:read");
  return (
    <>
      <AdminHeader title="Orders" intro={`${demoOrders.length} sample orders. Real orders replace these when checkout goes live.`} />
      <TableWrap caption="Orders">
        <thead><tr><Th>Order</Th><Th>Date</Th><Th>Customer</Th><Th>Fulfilment</Th><Th>Payment</Th><Th right>Total</Th></tr></thead>
        <tbody>
          {demoOrders.map((o) => (
            <tr key={o.id}>
              <Td><Link href={`/admin/orders/${o.id}`} className="font-medium underline-offset-4 hover:underline">{o.number}</Link></Td>
              <Td>{fmt.format(new Date(o.placedAt))}</Td>
              <Td>{demoCustomers.find((c) => c.id === o.customerId)?.name ?? "Unknown"}</Td>
              <Td><StatusBadge status={o.status} /></Td>
              <Td><PaymentBadge status={o.paymentStatus} /></Td>
              <Td right><Price paise={o.totalPaise} /></Td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </>
  );
}
