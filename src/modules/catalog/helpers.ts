import type { Product, ProductBadge, Sort } from "./types";

/**
 * Pure catalogue helpers over a product list. No data access, safe on the server and in client
 * components. Data comes from `queries.ts` (server) or `useCatalogue()` (client).
 */
const NEW_AFTER = "2026-10-01";

export function badgesFor(p: Product): ProductBadge[] {
  const b: ProductBadge[] = [];
  if (p.stock === 0) return ["Sold out"];
  if (p.compareAtPaise) b.push("Sale");
  if (p.isNew || p.createdAt >= NEW_AFTER) b.push("New");
  if (p.bestseller) b.push("Bestseller");
  if (p.stock <= 5) b.push("Low stock");
  return b.slice(0, 2);
}

export function sortProducts(list: Product[], sort: Sort): Product[] {
  const l = [...list];
  switch (sort) {
    case "price-asc": return l.sort((a, b) => a.pricePaise - b.pricePaise);
    case "price-desc": return l.sort((a, b) => b.pricePaise - a.pricePaise);
    case "newest": return l.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    default: return l.sort((a, b) => Number(!!b.bestseller) - Number(!!a.bestseller));
  }
}

/** Simple, deterministic text search over name, brand, tagline, collection and specs. */
export function searchIn(list: Product[], query: string): Product[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return list.filter((p) => {
    const hay = [p.name, p.brand, p.tagline, p.collection.replace(/-/g, " "), ...p.specs.map((s) => s.value)].join(" ").toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

export function relatedIn(list: Product[], p: Product, n = 4): Product[] {
  const same = list.filter((x) => x.collection === p.collection && x.id !== p.id);
  const rest = list.filter((x) => x.collection !== p.collection);
  return [...same, ...rest].slice(0, n);
}

export const FEATURED_SLUGS = [
  "open-back-studio-headphones",
  "75-hot-swap-mechanical-keyboard",
  "pocket-handheld-console",
  "instant-film-camera",
] as const;
