import { products } from "./products";
import type { Product, ProductBadge, Sort } from "./types";

/**
 * Read API for the catalogue. Today it reads the in-memory demo array; the database
 * milestone replaces these bodies (same signatures, now async) without touching UI.
 */
const NEW_AFTER = "2026-10-01";

export const getAllProducts = (): Product[] => products;
export const getProductBySlug = (slug: string) => products.find((p) => p.slug === slug);
export const getProductById = (id: string) => products.find((p) => p.id === id);
export const getProductsByCollection = (slug: string) => products.filter((p) => p.collection === slug);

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
export function searchProducts(query: string): Product[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return products.filter((p) => {
    const hay = [p.name, p.brand, p.tagline, p.collection.replace(/-/g, " "), ...p.specs.map((s) => s.value)].join(" ").toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

export function relatedProducts(p: Product, n = 4): Product[] {
  const same = products.filter((x) => x.collection === p.collection && x.id !== p.id);
  const rest = products.filter((x) => x.collection !== p.collection);
  return [...same, ...rest].slice(0, n);
}

export const FEATURED_SLUGS = [
  "open-back-studio-headphones",
  "75-hot-swap-mechanical-keyboard",
  "pocket-handheld-console",
  "instant-film-camera",
] as const;
export const getFeatured = () => FEATURED_SLUGS.map((s) => getProductBySlug(s)!);
