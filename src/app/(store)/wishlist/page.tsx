import type { Metadata } from "next";

import { PageHeader } from "@/components/page/page-header";
import { WishlistView } from "@/components/store/wishlist-view";

export const metadata: Metadata = { title: "Wishlist" };

export default function WishlistPage() {
  return (
    <>
      <PageHeader title="Wishlist" crumbs={[{ label: "Home", href: "/" }, { label: "Wishlist" }]} />
      <WishlistView />
    </>
  );
}
