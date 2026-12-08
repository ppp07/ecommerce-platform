import Link from "next/link";

import { StatusBadge, TestPaymentBadge } from "@/components/account/order-ui";
import { AdminHeader, TableWrap, Td, Th } from "@/components/admin/ui";
import { Price } from "@/components/store/price";
import { requirePermissionPage } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { ORDER_STATUSES, isOrderStatus } from "@/modules/orders/transitions";

export const metadata = { title: "Orders" };
const fmt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export default async function AdminOrders({ searchParams }: PageProps<"/admin/orders">) {
  await requirePermissionPage("order:read");
  const sp = await searchParams;
  const status = isOrderStatus(sp.status) ? sp.status : undefined;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const orders = await getDb().order.findMany({
    where: { ...(status ? { status } : {}), ...(q ? { OR: [{ number: { contains: q, mode: "insensitive" } }, { contactEmail: { contains: q, mode: "insensitive" } }] } : {}) },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { items: { select: { quantity: true } } },
  });
  return (
    <>
      <AdminHeader title="Orders" intro={`${orders.length} ${status ? status.toLowerCase() : ""} orders (latest 100). All orders are test orders: no payment is collected.`} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Order status" className="flex flex-wrap gap-1">
          {[["", "All"], ...ORDER_STATUSES.map((s) => [s, s.charAt(0) + s.slice(1).toLowerCase()])].map(([v, l]) => (
            <Link key={v} href={v ? `/admin/orders?status=${v}` : "/admin/orders"} aria-current={(status ?? "") === v ? "page" : undefined} className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm ${(status ?? "") === v ? "bg-ink text-ivory" : "border border-line hover:bg-sand"}`}>{l}</Link>
          ))}
        </nav>
        <form role="search" className="flex gap-2">
          {status && <input type="hidden" name="status" value={status} />}
          <label className="sr-only" htmlFor="oq">Search orders</label>
          <input id="oq" name="q" defaultValue={q} placeholder="Order number or email…" autoComplete="off" className="min-h-11 rounded-full border border-ink/40 bg-white px-4 text-sm" />
          <button className="inline-flex min-h-11 items-center rounded-full border border-ink px-5 text-sm hover:bg-ink hover:text-ivory">Search</button>
        </form>
      </div>
      <TableWrap caption="Orders">
        <thead><tr><Th>Order</Th><Th>Placed</Th><Th>Customer</Th><Th>Status</Th><Th>Payment</Th><Th right>Items</Th><Th right>Total</Th></tr></thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <Td><Link href={`/admin/orders/${o.id}`} className="font-medium underline-offset-4 hover:underline">{o.number}</Link></Td>
              <Td>{fmt.format(o.createdAt)}</Td>
              <Td className="spec break-all">{o.contactEmail}</Td>
              <Td><StatusBadge status={o.status} /></Td>
              <Td><TestPaymentBadge /></Td>
              <Td right className="tnum">{o.items.reduce((n, i) => n + i.quantity, 0)}</Td>
              <Td right><Price paise={o.totalPaise} /></Td>
            </tr>
          ))}
          {orders.length === 0 && <tr><Td className="text-mute">No orders match.</Td></tr>}
        </tbody>
      </TableWrap>
    </>
  );
}
