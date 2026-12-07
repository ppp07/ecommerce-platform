import type { Metadata } from "next";

import { PageHeader } from "@/components/page/page-header";
import { CartPageView } from "@/components/store/cart-page-view";

export const metadata: Metadata = { title: "Your cart" };

export default function CartPage() {
  return (
    <>
      <PageHeader title="Your cart" crumbs={[{ label: "Home", href: "/" }, { label: "Cart" }]} />
      <CartPageView />
    </>
  );
}
