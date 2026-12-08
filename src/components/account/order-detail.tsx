import { OrderTimeline, StatusBadge, TestPaymentBadge } from "@/components/account/order-ui";
import { Price } from "@/components/store/price";
import type { OrderStatusName } from "@/modules/orders/transitions";

const when = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kolkata" });

export type OrderView = {
  id: string; number: string; status: OrderStatusName; createdAt: Date; contactEmail: string;
  subtotalPaise: number; shippingPaise: number; taxPaise: number; totalPaise: number;
  shipName: string; shipPhone: string; shipLine1: string; shipLine2: string | null; shipLandmark: string | null; shipCity: string; shipState: string; shipPincode: string;
  items: { id: string; name: string; sku: string; brand: string; unitPricePaise: number; quantity: number; lineTotalPaise: number }[];
  events: { id: string; toStatus: OrderStatusName; createdAt: Date; note: string | null }[];
};

/** Read-only order summary, shared by the confirmation page and order history detail. Values are the purchase-time snapshots. */
export function OrderDetail({ order }: { order: OrderView }) {
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={order.status} />
        <TestPaymentBadge />
        <span className="spec text-mute">Placed {when.format(order.createdAt)}</span>
      </div>
      <OrderTimeline status={order.status} />
      <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr]">
        <section aria-labelledby="items-h">
          <h2 id="items-h" className="font-display text-2xl font-bold">Items</h2>
          <ul className="mt-3 divide-y divide-line">
            {order.items.map((i) => (
              <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                <span><span className="font-medium">{i.name}</span><span className="spec block text-mute">{i.sku} · {i.brand} · Qty {i.quantity} × <Price paise={i.unitPricePaise} className="font-normal" /></span></span>
                <Price paise={i.lineTotalPaise} />
              </li>
            ))}
          </ul>
          <dl className="mt-4 ml-auto max-w-xs space-y-1 border-t border-ink pt-4">
            <div className="flex justify-between"><dt>Subtotal</dt><dd><Price paise={order.subtotalPaise} /></dd></div>
            <div className="flex justify-between"><dt>Shipping</dt><dd>{order.shippingPaise === 0 ? <span className="spec">Free</span> : <Price paise={order.shippingPaise} />}</dd></div>
            <div className="flex justify-between border-t border-line pt-2 text-xl font-bold"><dt>Total</dt><dd><Price paise={order.totalPaise} /></dd></div>
            <p className="spec text-mute">Includes <Price paise={order.taxPaise} className="font-normal" /> GST. Nothing was charged: this is a test order.</p>
          </dl>
        </section>
        <section aria-labelledby="ship-h" className="space-y-6">
          <div>
            <h2 id="ship-h" className="font-display text-2xl font-bold">Delivering to</h2>
            <address className="mt-3 text-sm not-italic">
              {order.shipName}<br />{order.shipLine1}{order.shipLine2 ? `, ${order.shipLine2}` : ""}<br />{order.shipLandmark ? `${order.shipLandmark}, ` : ""}{order.shipCity}, {order.shipState} {order.shipPincode}<br />Mobile {order.shipPhone}
            </address>
          </div>
          <div>
            <h2 className="font-display text-xl font-bold">History</h2>
            <ol className="mt-2 space-y-1 text-sm">
              {order.events.map((e) => (
                <li key={e.id}><span className="capitalize">{e.toStatus.toLowerCase()}</span> <span className="spec text-mute">· {when.format(e.createdAt)}{e.note ? ` · ${e.note}` : ""}</span></li>
              ))}
            </ol>
          </div>
        </section>
      </div>
    </div>
  );
}
