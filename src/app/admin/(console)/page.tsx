import Link from "next/link";

import { AdminHeader, Card, Metric } from "@/components/admin/ui";
import { formatINR } from "@/lib/money";
import { requireStaffPage } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { StatusBadge } from "@/components/account/order-ui";
import { Price } from "@/components/store/price";
import { catalogueStats, listAdminProducts, orderStats, recentAudit, recentOrders } from "@/modules/admin/queries";

export const metadata = { title: "Overview" };
const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default async function AdminOverview() {
  const user = await requireStaffPage();
  const [stats, attention, audit, orders, recent] = await Promise.all([
    catalogueStats(),
    listAdminProducts({ low: true, status: "PUBLISHED" }),
    can(user.role, "audit:read") ? recentAudit(10) : Promise.resolve([]),
    orderStats(),
    recentOrders(),
  ]);
  return (
    <>
      <AdminHeader title="Overview" intro="Live catalogue and inventory from the database." />
      <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Published" value={String(stats.published)} note={`${stats.draft} drafts · ${stats.archived} archived`} />
        <Metric label="Units on hand" value={stats.units.toLocaleString("en-IN")} note="published products" />
        <Metric label="Low stock" value={String(stats.low)} note="at or under threshold" />
        <Metric label="Sold out" value={String(stats.soldOut)} note="nothing available" />
        <Metric label="Orders" value={String(orders.total)} note={`${orders.pending} pending · ${orders.processing} processing`} />
        <Metric label="Test order value" value={formatINR(orders.valuePaise)} note="excludes cancelled · no payments taken" />
      </section>
      <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-[1.2fr_1fr]">
        <section aria-labelledby="recent-orders">
          <h2 id="recent-orders" className="mb-3 font-display text-xl font-bold">Recent orders</h2>
          <Card className="p-0">
            {recent.length === 0 ? <p className="px-5 py-4 text-mute">No orders yet.</p> : (
              <ul className="divide-y divide-line">
                {recent.map((o) => (
                  <li key={o.id}>
                    <Link href={`/admin/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-sand/60">
                      <span className="font-medium">{o.number}</span>
                      <span className="flex items-center gap-2"><StatusBadge status={o.status} /><Price paise={o.totalPaise} /></span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
        <section aria-labelledby="inventory">
          <h2 id="inventory" className="mb-3 font-display text-xl font-bold">Inventory: needs attention</h2>
          <Card className="p-0">
            {attention.length === 0 ? <p className="px-5 py-4 text-mute">Everything is comfortably stocked.</p> : (
              <ul className="divide-y divide-line">
                {attention.slice(0, 10).map((p) => {
                  const avail = (p.inventory?.quantity ?? 0) - (p.inventory?.reserved ?? 0);
                  return (
                    <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <Link href={`/admin/products/${p.id}/edit`} className="font-medium underline-offset-4 hover:underline">{p.name}</Link>
                      <span className={`spec rounded-full px-2.5 py-1 ${avail <= 0 ? "bg-ink text-ivory" : "bg-butter text-ink"}`}>{avail <= 0 ? "Sold out" : `${avail} left`}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </section>
        {can(user.role, "audit:read") && (
          <section aria-labelledby="audit">
            <h2 id="audit" className="mb-3 font-display text-xl font-bold">Recent admin activity</h2>
            <Card className="p-0">
              {audit.length === 0 ? <p className="px-5 py-4 text-mute">No activity yet.</p> : (
                <ul className="divide-y divide-line text-sm">
                  {audit.map((a) => (
                    <li key={a.id} className="px-5 py-3">
                      <span className="font-medium">{a.action}</span> <span className="spec text-mute">{a.entity} {a.entityId?.slice(0, 14)}</span>
                      <span className="spec block text-mute">{a.actorEmail} · {when.format(a.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>
        )}
      </div>
    </>
  );
}
