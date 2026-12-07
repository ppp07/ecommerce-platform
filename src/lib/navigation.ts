import { collections } from "@/lib/collections";

export const primaryNav = [
  { label: "Shop", href: "/shop" },
  ...collections.map((c) => ({ label: c.name, href: `/collections/${c.slug}` })),
  { label: "Gadget Match", href: "/gadget-match" },
];

export const utilityNav = [
  { label: "Wishlist", href: "/wishlist" },
  { label: "Account", href: "/account" },
];
