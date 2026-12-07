import type { Metadata } from "next";
import Link from "next/link";

import { PaymentBadge, StatusBadge } from "@/components/account/order-ui";
import { Price } from "@/components/store/price";
import { DEMO_ACCOUNT, ordersFor } from "@/modules/accounts/demo-customers";

export const metadata: Metadata = { title: "Order history" };

export default function OrdersPage() {
  const orders = ordersFor(DEMO_ACCOUNT.id);
  return (
    <>
      <h1 className="display-lg text-display-lg">Order history</h1>
      {orders.length === 0 ? <p className="text-mute">No orders yet.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left">
            <caption className="sr-only">Sample orders</caption>
            <thead className="spec text-mute"><tr><th scope="col" className="py-2 font-normal">Order</th><th scope="col" className="font-normal">Placed</th><th scope="col" className="font-normal">Status</th><th scope="col" className="font-normal">Payment</th><th scope="col" className="text-right font-normal">Total</th></tr></thead>
            <tbody className="divide-y divide-line border-y border-line">
              {orders.map((o) => (
                <tr key={o.id}>
                  <th scope="row" className="py-4 font-medium"><Link href={`/account/orders/${o.id}`} className="underline underline-offset-4">{o.number}</Link></th>
                  <td className="spec">{o.placedAt}</td>
                  <td><StatusBadge status={o.status} /></td>
                  <td><PaymentBadge status={o.paymentStatus} /></td>
                  <td className="text-right"><Price paise={o.totalPaise} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
