"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { SignOutButton } from "@/components/account/auth-forms";
import { cn } from "@/lib/utils";

const items = [
  { label: "Overview", href: "/account" },
  { label: "Orders", href: "/account/orders" },
  { label: "Addresses", href: "/account/addresses" },
  { label: "Wishlist", href: "/wishlist" },
];

export function AccountNav() {
  const path = usePathname();
  return (
    <nav aria-label="Account" className="flex gap-1 overflow-x-auto lg:flex-col">
      {items.map((i) => {
        const on = i.href === "/account" ? path === "/account" : path.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={cn("inline-flex min-h-11 shrink-0 items-center rounded-full px-4", on ? "bg-ink text-ivory" : "hover:bg-sand")}>
            {i.label}
          </Link>
        );
      })}
      <SignOutButton className="inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-mute hover:bg-sand hover:text-ink" />
    </nav>
  );
}
