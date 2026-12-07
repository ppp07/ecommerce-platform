"use client";

import { Heart } from "lucide-react";
import { motion } from "motion/react";

import { useWishlist } from "@/modules/wishlist/store";
import { cn } from "@/lib/utils";

/** Heart toggle with a spring pop. Demo persistence (device-local) until accounts exist. */
export function WishlistButton({ productId, name, className }: { productId: string; name: string; className?: string }) {
  const { has, toggle } = useWishlist();
  const on = has(productId);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? `Remove ${name} from wishlist` : `Add ${name} to wishlist`}
      onClick={() => toggle(productId)}
      data-cursor={on ? "Saved" : "Save"}
      className={cn(
        "inline-flex size-11 items-center justify-center rounded-full bg-ivory/90 text-ink transition-colors hover:bg-ink hover:text-ivory",
        className,
      )}
    >
      <motion.span key={String(on)} initial={{ scale: on ? 0.6 : 1 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 14 }} className="inline-flex">
        <Heart className={cn("size-5", on && "fill-coral text-coral")} aria-hidden="true" />
      </motion.span>
    </button>
  );
}
