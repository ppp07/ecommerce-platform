import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CancelOrderButton } from "@/components/account/cancel-order-button";
import { OrderDetail } from "@/components/account/order-detail";
import { requireUser } from "@/lib/auth/session";
import { reportIfForeign } from "@/lib/soc/ownership";
import { getOrderForUser } from "@/modules/orders/server";

export const metadata: Metadata = { title: "Order", robots: { index: false } };

export default async function OrderPage({ params }: PageProps<"/account/orders/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/account/orders/${id}`);
  const order = await getOrderForUser(user.id, id); // filtered by owner: someone else's order is indistinguishable from a missing one
  if (!order) {
    await reportIfForeign(user, "order", id);
    notFound();
  }
  return (
    <>
      <Link href="/account/orders" className="spec underline underline-offset-4">All orders</Link>
      <h1 className="display-lg text-display-lg">Order {order.number}</h1>
      <OrderDetail order={order} />
      {order.status === "PENDING" && <CancelOrderButton orderId={order.id} number={order.number} />}
    </>
  );
}
