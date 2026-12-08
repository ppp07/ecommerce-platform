"use client";

import Link from "next/link";

import { ProductGrid } from "@/components/store/product-grid";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useCatalogue } from "@/components/store/catalogue-provider";
import { useWishlist } from "@/modules/wishlist/store";

export function WishlistView() {
  const { ids, signedIn } = useWishlist();
  const { byId } = useCatalogue();
  const items = ids.flatMap((id) => byId(id) ?? []);
  return (
    <div className="container-wide pb-20">
      <p className="spec mb-8 max-w-xl text-mute">{signedIn ? "Saved to your account. It follows you across devices and survives sign-out." : "Saved on this device only. Sign in and it will follow you across devices and survive sign-out."}</p>
      {items.length === 0 ? (
        <div className="max-w-xl">
          <h2 className="display-md text-display-md">Nothing saved yet.</h2>
          <p className="mt-3 text-lg text-mute">Tap the heart on any product to keep it here.</p>
          <Link href="/shop" className={cn(buttonVariants({ size: "lg" }), "mt-6")}>Browse the shop</Link>
        </div>
      ) : (
        <ProductGrid products={items} label="Wishlist" />
      )}
    </div>
  );
}
