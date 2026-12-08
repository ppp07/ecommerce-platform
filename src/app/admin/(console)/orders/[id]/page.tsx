import { requirePermissionPage } from "@/lib/auth/session";
import { notFound } from "next/navigation";

import { OrderTimeline, PaymentBadge, StatusBadge } from "@/components/account/order-ui";
import { AdminHeader, Card, TableWrap, Td, Th } from "@/components/admin/ui";
import { StatusControl } from "@/components/admin/status-control";
import { Price } from "@/components/store/price";
import { demoCustomers } from "@/modules/accounts/demo-customers";
import { demoOrders, getDemoOrder } from "@/modules/orders/demo-orders";

export const dynamicParams = false;
export const generateStaticParams = () => demoOrders.map((o) => ({ id: o.id }));

export default async function AdminOrder({ params }: PageProps<"/admin/orders/[id]">) {
  await requirePermissionPage("order:read");
  const { id } = await params;
  const o = getDemoOrder(id);
  if (!o) notFound();
  const customer = demoCustomers.find((c) => c.id === o.customerId);
  const a = o.shippingAddress;
  return (
    <>
      <AdminHeader title={`Order ${o.number}`} intro={`Placed ${new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(new Date(o.placedAt))}`}>
        <div className="flex gap-2"><StatusBadge status={o.status} /><PaymentBadge status={o.paymentStatus} /></div>
      </AdminHeader>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          <TableWrap caption="Line items (snapshots taken at purchase)">
            <thead><tr><Th>Item</Th><Th right>Unit</Th><Th right>Qty</Th><Th right>Line</Th></tr></thead>
            <tbody>
              {o.lines.map((l) => (
                <tr key={l.productId}>
                  <Td><span className="font-medium">{l.name}</span><span className="spec block text-mute">{l.sku} · {l.brand}</span></Td>
                  <Td right><Price paise={l.unitPricePaise} /></Td>
                  <Td right className="tnum">{l.qty}</Td>
                  <Td right><Price paise={l.unitPricePaise * l.qty} /></Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Card>
            <dl className="ml-auto grid max-w-xs grid-cols-2 gap-y-1 text-sm">
              <dt>Subtotal</dt><dd className="text-right"><Price paise={o.subtotalPaise} /></dd>
              <dt>Shipping</dt><dd className="text-right"><Price paise={o.shippingPaise} /></dd>
              <dt>Tax</dt><dd className="text-right"><Price paise={o.taxPaise} /></dd>
              <dt className="font-bold">Total</dt><dd className="text-right font-bold"><Price paise={o.totalPaise} /></dd>
            </dl>
          </Card>
        </div>
        <div className="space-y-6">
          <Card><StatusControl initial={o.status} /></Card>
          <Card><h2 className="mb-3 font-display text-lg font-bold">Progress</h2><OrderTimeline status={o.status} /></Card>
          <Card>
            <h2 className="mb-2 font-display text-lg font-bold">Customer</h2>
            <p>{customer?.name}</p><p className="spec text-mute">{customer?.email}</p>
            <h2 className="mt-4 mb-2 font-display text-lg font-bold">Ship to</h2>
            <address className="text-sm not-italic">{a.name}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}, {a.state} {a.pincode}</address>
          </Card>
        </div>
      </div>
    </>
  );
}
