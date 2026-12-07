import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { OrderTimeline, PaymentBadge, StatusBadge } from "@/components/account/order-ui";
import { Breadcrumbs } from "@/components/page/page-header";
import { Price } from "@/components/store/price";
import { DEMO_ACCOUNT, ordersFor } from "@/modules/accounts/demo-customers";

export const dynamicParams = false;
export const generateStaticParams = () => ordersFor(DEMO_ACCOUNT.id).map((o) => ({ id: o.id }));
export const metadata: Metadata = { title: "Order details" };

export default async function OrderDetailPage({ params }: PageProps<"/account/orders/[id]">) {
  const { id } = await params;
  const o = ordersFor(DEMO_ACCOUNT.id).find((x) => x.id === id);
  if (!o) notFound();
  return (
    <>
      <Breadcrumbs items={[{ label: "Account", href: "/account" }, { label: "Orders", href: "/account/orders" }, { label: o.number }]} />
      <div className="flex flex-wrap items-center gap-3"><h1 className="display-lg text-display-lg">{o.number}</h1><StatusBadge status={o.status} /><PaymentBadge status={o.paymentStatus} /></div>
      <p className="spec text-mute">Placed {o.placedAt}. Line items are snapshots: later price changes would not alter this order.</p>
      <OrderTimeline status={o.status} />
      <section aria-labelledby="items-title">
        <h2 id="items-title" className="font-display text-2xl font-bold">Items</h2>
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {o.lines.map((l) => (
            <li key={l.productId} className="flex items-center justify-between gap-4 py-4">
              <span><span className="block font-medium">{l.name}</span><span className="spec text-mute">{l.brand} · {l.sku} · Qty {l.qty}</span></span>
              <Price paise={l.unitPricePaise * l.qty} />
            </li>
          ))}
        </ul>
        <dl className="mt-4 ml-auto max-w-xs space-y-1">
          <div className="flex justify-between"><dt>Subtotal</dt><dd><Price paise={o.subtotalPaise} /></dd></div>
          <div className="flex justify-between"><dt>Shipping</dt><dd><Price paise={o.shippingPaise} /></dd></div>
          <div className="flex justify-between border-t border-ink pt-2 text-lg"><dt>Total</dt><dd><Price paise={o.totalPaise} /></dd></div>
          <p className="spec text-mute">Includes GST of <Price paise={o.taxPaise} />.</p>
        </dl>
      </section>
      <section aria-labelledby="ship-title" className="rounded-(--radius-tile) bg-sand p-6">
        <h2 id="ship-title" className="font-display text-xl font-bold">Delivery address (sample)</h2>
        <address className="mt-2 not-italic">{o.shippingAddress.name}<br />{o.shippingAddress.line1}<br />{o.shippingAddress.city}, {o.shippingAddress.state} {o.shippingAddress.pincode}</address>
      </section>
      <Link href="/account/orders" className="inline-flex min-h-11 items-center underline underline-offset-4">Back to orders</Link>
    </>
  );
}
