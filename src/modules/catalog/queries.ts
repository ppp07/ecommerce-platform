import "server-only";

import { cache } from "react";

import { getCollection, type Collection } from "@/lib/collections";

import { relatedIn, searchIn } from "./helpers";
import { FEATURED_SLUGS } from "./helpers";
import { loadCatalogue } from "./repository";
import type { Product } from "./types";

/**
 * Server read API for the catalogue (async, database-backed). Pure helpers that also run in the
 * browser (badges, sorting) live in `helpers.ts`; client components get products from `useCatalogue()`.
 */
const catalogue = cache(loadCatalogue);

export const getAllProducts = async (): Promise<Product[]> => (await catalogue()).products;
export const getCategories = async () => (await catalogue()).categories;
export const getCatalogueSource = async () => (await catalogue()).source;
export const getProductBySlug = async (slug: string) => (await getAllProducts()).find((p) => p.slug === slug);
export const getProductById = async (id: string) => (await getAllProducts()).find((p) => p.id === id);
export const getProductsByCollection = async (slug: string) => (await getAllProducts()).filter((p) => p.collection === slug);
export const searchProducts = async (query: string) => searchIn(await getAllProducts(), query);
export const relatedProducts = async (p: Product, n = 4) => relatedIn(await getAllProducts(), p, n);

export async function getFeatured(): Promise<Product[]> {
  const all = await getAllProducts();
  return FEATURED_SLUGS.flatMap((s) => all.find((p) => p.slug === s) ?? []);
}

/**
 * Collection for a category slug. The built-in collections carry bespoke art; categories created in the
 * admin get a neutral fallback so their products still render (they are not added to the main navigation).
 */
export async function resolveCollection(slug: string): Promise<Collection | undefined> {
  const builtIn = getCollection(slug);
  if (builtIn) return builtIn;
  const cat = (await getCategories()).find((c) => c.slug === slug);
  return cat ? { slug: cat.slug, name: cat.name, blurb: cat.blurb, items: [], art: "headphones", tile: "var(--color-sand)", accent: "#e56a4c" } : undefined;
}
