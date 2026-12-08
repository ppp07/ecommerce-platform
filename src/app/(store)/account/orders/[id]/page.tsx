import { notFound } from "next/navigation";

import { requireUser } from "@/lib/auth/session";

export default async function OrderPage() {
  await requireUser("/account/orders");
  notFound(); // real order records arrive with checkout
}
