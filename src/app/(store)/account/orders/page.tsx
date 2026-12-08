import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Order history" };

export default async function OrdersPage() {
  await requireUser("/account/orders");
  return (
    <>
      <h1 className="display-lg text-display-lg">Order history</h1>
      <p className="text-mute">No orders yet.</p>
      <Link href="/shop" className={buttonVariants({ variant: "outline", size: "sm" })}>Browse the shop</Link>
    </>
  );
}
