"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Package, Tags, ShoppingBag, Users, Store } from "lucide-react";

import { cn } from "@/lib/utils";

const items = [
  { label: "Overview", href: "/admin", icon: LayoutDashboard },
  { label: "Products", href: "/admin/products", icon: Package },
  { label: "Categories", href: "/admin/categories", icon: Tags },
  { label: "Orders", href: "/admin/orders", icon: ShoppingBag },
  { label: "Customers", href: "/admin/customers", icon: Users },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="flex gap-1 overflow-x-auto lg:flex-col">
      {items.map(({ label, href, icon: Icon }) => {
        const on = href === "/admin" ? path === "/admin" : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={on ? "page" : undefined} className={cn("inline-flex min-h-11 shrink-0 items-center gap-3 rounded-lg px-3 text-sm font-medium", on ? "bg-lime text-ink" : "text-ivory/80 hover:bg-white/10 hover:text-ivory")}>
            <Icon className="size-4" aria-hidden="true" /> {label}
          </Link>
        );
      })}
      <Link href="/" className="mt-0 inline-flex min-h-11 shrink-0 items-center gap-3 rounded-lg px-3 text-sm text-ivory/60 hover:bg-white/10 hover:text-ivory lg:mt-6">
        <Store className="size-4" aria-hidden="true" /> View storefront
      </Link>
    </nav>
  );
}
