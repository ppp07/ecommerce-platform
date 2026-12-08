import Link from "next/link";

import { PaymentBadge, StatusBadge } from "@/components/account/order-ui";
import { AdminHeader, Card, Metric } from "@/components/admin/ui";
import { Price } from "@/components/store/price";
import { formatINR } from "@/lib/money";
import { getAllProducts } from "@/modules/catalog/queries";
import { demoOrders } from "@/modules/orders/demo-orders";

export default async function AdminOverview() {
  const products = await getAllProducts();
  const paid = demoOrders.filter((o) => o.paymentStatus === "paid");
  const revenue = paid.reduce((s, o) => s + o.totalPaise, 0);
  const low = products.filter((p) => p.stock <= 5).sort((a, b) => a.stock - b.stock);
  const inventoryValue = products.reduce((s, p) => s + p.stock * p.pricePaise, 0);

  return (
    <>
      <AdminHeader title="Overview" intro="Sample metrics from demonstration data." />
      <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Revenue (paid, sample)" value={formatINR(revenue)} note={`${paid.length} paid orders`} />
        <Metric label="Orders" value={String(demoOrders.length)} note={`${demoOrders.filter((o) => o.status === "processing" || o.status === "pending").length} to fulfil`} />
        <Metric label="Products" value={String(products.length)} note={`${products.filter((p) => p.stock === 0).length} sold out`} />
        <Metric label="Stock value (retail)" value={formatINR(inventoryValue)} note={`${low.length} low or out of stock`} />
      </section>
      <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section aria-labelledby="recent-orders">
          <h2 id="recent-orders" className="mb-3 font-display text-xl font-bold">Recent orders</h2>
          <Card className="p-0">
            <ul className="divide-y divide-line">
              {demoOrders.slice().reverse().slice(0, 5).map((o) => (
                <li key={o.id}>
                  <Link href={`/admin/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-sand/60">
                    <span className="font-medium">{o.number}</span>
                    <span className="flex items-center gap-2"><StatusBadge status={o.status} /><PaymentBadge status={o.paymentStatus} /><Price paise={o.totalPaise} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </section>
        <section aria-labelledby="inventory">
          <h2 id="inventory" className="mb-3 font-display text-xl font-bold">Inventory: needs attention</h2>
          <Card className="p-0">
            <ul className="divide-y divide-line">
              {low.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <Link href={`/admin/products/${p.id}/edit`} className="font-medium underline-offset-4 hover:underline">{p.name}</Link>
                  <span className={`spec rounded-full px-2.5 py-1 ${p.stock === 0 ? "bg-ink text-ivory" : "bg-butter text-ink"}`}>{p.stock === 0 ? "Sold out" : `${p.stock} left`}</span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      </div>
      <Card className="mt-8 border-ink">
        <h2 className="font-display text-lg font-bold">Before this goes live</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-mute">
          <li>Protect every <code className="spec">/admin</code> route and action on the server with a session and admin-role check.</li>
          <li>Record each change in an append-only audit log.</li>
          <li>Replace sample data with database-backed repositories.</li>
        </ul>
      </Card>
    </>
  );
}
