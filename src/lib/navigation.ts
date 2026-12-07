import { collections } from "@/lib/collections";

export const primaryNav = [
  ...collections.map((c) => ({ label: c.name, href: `/collections/${c.slug}` })),
  { label: "Gadget Match", href: "/gadget-match" },
];
