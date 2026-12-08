import type { Metadata } from "next";
import Link from "next/link";

import { StatusBadge } from "@/components/account/order-ui";
import { Price } from "@/components/store/price";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { listOrdersForUser } from "@/modules/orders/server";

export const metadata: Metadata = { title: "Order history" };
const fmt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

export default async function OrdersPage() {
  const user = await requireUser("/account/orders");
  const orders = await listOrdersForUser(user.id); // scoped to the session user
  return (
    <>
      <h1 className="display-lg text-display-lg">Order history</h1>
      {orders.length === 0 ? (
        <>
          <p className="text-mute">No orders yet.</p>
          <Link href="/shop" className={buttonVariants({ variant: "outline", size: "sm" })}>Browse the shop</Link>
        </>
      ) : (
        <ul className="divide-y divide-line rounded-(--radius-tile) border border-line bg-card">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/account/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-sand/60">
                <span>
                  <span className="font-medium">{o.number}</span>
                  <span className="spec block text-mute">{fmt.format(o.createdAt)} · {o.items.reduce((n, i) => n + i.quantity, 0)} items · test order</span>
                </span>
                <span className="flex items-center gap-3"><StatusBadge status={o.status} /><Price paise={o.totalPaise} /></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
