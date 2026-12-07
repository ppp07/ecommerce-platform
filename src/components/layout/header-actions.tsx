"use client";

import Link from "next/link";
import { Heart, User } from "lucide-react";

import { SearchDialog } from "@/components/layout/search-dialog";
import { CartButton } from "@/components/store/cart-feedback";
import { useWishlist } from "@/modules/wishlist/store";

export function HeaderActions() {
  const { count } = useWishlist();
  const icon = "inline-flex size-11 items-center justify-center rounded-full hover:bg-sand";
  return (
    <div className="flex items-center">
      <SearchDialog />
      <Link href="/wishlist" className={`${icon} relative`} aria-label={`Wishlist, ${count} ${count === 1 ? "item" : "items"}`} data-cursor="Wishlist">
        <Heart className="size-5" aria-hidden="true" />
        {count > 0 && <span className="spec tnum absolute top-1 right-0.5 min-w-4 rounded-full bg-coral px-1 text-center text-[0.65rem] text-ink">{count}</span>}
      </Link>
      <Link href="/account" className={`${icon} hidden sm:inline-flex`} aria-label="Account" data-cursor="Account">
        <User className="size-5" aria-hidden="true" />
      </Link>
      <CartButton />
    </div>
  );
}
