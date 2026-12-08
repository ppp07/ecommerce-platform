import "server-only";

import { cache } from "react";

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
