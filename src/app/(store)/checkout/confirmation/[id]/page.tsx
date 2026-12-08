import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { OrderDetail } from "@/components/account/order-detail";
import { CartRefresh } from "@/components/store/cart-refresh";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { reportIfForeign } from "@/lib/soc/ownership";
import { getOrderForUser } from "@/modules/orders/server";

export const metadata: Metadata = { title: "Order placed", robots: { index: false } };

export default async function ConfirmationPage({ params }: PageProps<"/checkout/confirmation/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/checkout/confirmation/${id}`);
  const order = await getOrderForUser(user.id, id); // another customer's order id is a 404
  if (!order) {
    await reportIfForeign(user, "order", id);
    notFound();
  }
  return (
    <section className="container-wide space-y-8 py-12 lg:py-16">
      <CartRefresh />
      <div className="max-w-2xl">
        <p className="spec rounded-full bg-lime px-3 py-1 inline-block text-ink">Test order placed</p>
        <h1 className="display-lg mt-4 text-display-lg">Thank you. Order {order.number} is in.</h1>
        <p className="mt-3 text-lg text-mute">This is a demonstration store: <b className="text-ink">no payment was taken</b> and nothing will ship. We have kept the stock aside and saved the order to your account.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href={`/account/orders/${order.id}`} className={buttonVariants({ size: "md" })}>View order</Link>
          <Link href="/shop" className={buttonVariants({ variant: "outline", size: "md" })}>Keep shopping</Link>
        </div>
      </div>
      <OrderDetail order={order} />
    </section>
  );
}
