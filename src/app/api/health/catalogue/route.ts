import { NextResponse } from "next/server";

import { getAllProducts, getCatalogueSource, getCategories } from "@/modules/catalog/queries";

/** Operational check: which source backs the catalogue and how many records it holds. No secrets. */
export async function GET() {
  try {
    const [source, products, categories] = await Promise.all([getCatalogueSource(), getAllProducts(), getCategories()]);
    return NextResponse.json({ ok: true, source, products: products.length, categories: categories.length }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
