"use client";

import { createContext, useContext, useMemo } from "react";

import type { Product } from "@/modules/catalog/types";

type Catalogue = { products: Product[]; byId: (id: string) => Product | undefined };
const Ctx = createContext<Catalogue | null>(null);

/**
 * Hands the server-loaded catalogue (25 products) to client components such as the cart, wishlist and
 * recommendations, which need product lookups but cannot query the database themselves.
 */
export function CatalogueProvider({ products, children }: { products: Product[]; children: React.ReactNode }) {
  const value = useMemo(() => {
    const map = new Map(products.map((p) => [p.id, p]));
    return { products, byId: (id: string) => map.get(id) };
  }, [products]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCatalogue(): Catalogue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCatalogue must be used inside <CatalogueProvider>.");
  return v;
}
