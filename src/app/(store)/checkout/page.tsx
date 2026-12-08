import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";

import { CheckoutForm } from "@/components/store/checkout-form";
import { PageHeader } from "@/components/page/page-header";
import { Price } from "@/components/store/price";
import { requireVerifiedUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { getCartSnapshot } from "@/modules/cart/server";
import { getAllProducts } from "@/modules/catalog/queries";
import { FREE_SHIPPING_THRESHOLD_PAISE, totals } from "@/modules/orders/pricing";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default async function CheckoutPage() {
  // Anonymous visitors are redirected to sign in, unverified customers to verification: both on the server.
  const user = await requireVerifiedUser("/checkout");
  const [cart, addresses, catalogue] = await Promise.all([
    getCartSnapshot(user.id),
    getDb().address.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] }),
    getAllProducts(),
  ]);
  if (cart.lines.length === 0) redirect("/cart");

  const byId = new Map(catalogue.map((p) => [p.id, p]));
  const lines = cart.lines.flatMap((l) => (byId.has(l.productId) ? [{ ...l, product: byId.get(l.productId)! }] : []));
  const t = totals(cart.subtotalPaise); // computed on the server from database prices
  const short = cart.lines.find((l) => l.qty > l.available);
  const blocked = short ? (short.available > 0 ? `Only ${short.available} of ${byId.get(short.productId)?.name ?? "an item"} left. Lower the quantity in your cart.` : `${byId.get(short.productId)?.name ?? "An item"} is sold out. Remove it from your cart to continue.`) : null;

  return (
    <>
      <PageHeader title="Checkout" crumbs={[{ label: "Home", href: "/" }, { label: "Cart", href: "/cart" }, { label: "Checkout" }]} />
      <div className="container-wide grid gap-10 pb-20 lg:grid-cols-[1.4fr_1fr]">
        <CheckoutForm
          addresses={addresses.map((a) => ({ id: a.id, fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2, landmark: a.landmark, city: a.city, state: a.state, pincode: a.pincode, isDefault: a.isDefault, label: a.label }))}
          expectedTotalPaise={t.totalPaise}
          blocked={blocked}
        />
        <aside aria-label="Order summary" className="h-fit rounded-(--radius-tile) bg-sand p-6 lg:sticky lg:top-28">
          <h2 className="font-display text-2xl font-bold tracking-tight">Order summary</h2>
          <ul className="mt-4 divide-y divide-line">
            {lines.map(({ product, qty, lineTotalPaise }) => (
              <li key={product.id} className="flex gap-3 py-3">
                <span className="relative size-14 shrink-0 overflow-hidden rounded-md bg-card">{product.images?.[0]?.src && <Image src={product.images[0].src} alt="" fill sizes="56px" className="object-contain p-1" />}</span>
                <span className="min-w-0 flex-1 text-sm"><span className="block font-medium">{product.name}</span><span className="spec text-mute">Qty {qty}</span></span>
                <Price paise={lineTotalPaise} />
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-2 border-t border-ink pt-4">
            <div className="flex justify-between"><dt>Subtotal</dt><dd><Price paise={t.subtotalPaise} /></dd></div>
            <div className="flex justify-between"><dt>Shipping</dt><dd>{t.shippingPaise === 0 ? <span className="spec">Free</span> : <Price paise={t.shippingPaise} />}</dd></div>
            <div className="flex justify-between border-t border-ink pt-3 text-xl"><dt>Total</dt><dd><Price paise={t.totalPaise} /></dd></div>
          </dl>
          <p className="spec mt-2 text-mute">Includes <Price paise={t.taxPaise} className="font-normal" /> GST (18%). Free shipping from <Price paise={FREE_SHIPPING_THRESHOLD_PAISE} className="font-normal" />. Nothing is charged.</p>
        </aside>
      </div>
    </>
  );
}
