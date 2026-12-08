"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { flushPending } from "@/modules/shopping/account-state";

/**
 * Link to /checkout that first waits for the shopper's pending cart changes to reach the server, so the
 * checkout page (rendered on the server) never shows a cart that is one click behind. Modified clicks
 * (new tab, etc.) and keyboard activation behave like a normal link.
 */
export function CheckoutLink({ className, onNavigate, ...rest }: Omit<React.ComponentProps<typeof Link>, "href"> & { onNavigate?: () => void }) {
  const router = useRouter();
  return (
    <Link
      {...rest}
      href="/checkout"
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        void flushPending().then(() => {
          onNavigate?.();
          router.push("/checkout");
        });
      }}
    />
  );
}
