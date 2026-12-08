import type { Metadata } from "next";

import { PageHeader } from "@/components/page/page-header";
import { FilterBar } from "@/components/store/filter-bar";
import { ProductGrid } from "@/components/store/product-grid";
import { getCollection } from "@/lib/collections";
import { sortProducts } from "@/modules/catalog/helpers";
import { getAllProducts } from "@/modules/catalog/queries";
import type { Sort } from "@/modules/catalog/types";

export const metadata: Metadata = { title: "Shop" };
const SORTS: Sort[] = ["featured", "newest", "price-asc", "price-desc"];

export default async function ShopPage({ searchParams }: PageProps<"/shop">) {
  const sp = await searchParams;
  const category = typeof sp.category === "string" && getCollection(sp.category) ? sp.category : undefined;
  const sort = (SORTS as string[]).includes(String(sp.sort)) ? (sp.sort as Sort) : "featured";
  const list = sortProducts((await getAllProducts()).filter((p) => !category || p.collection === category), sort);

  return (
    <>
      <PageHeader title="Shop" intro="Everything in the demonstration catalogue. Filter by collection or sort by price." crumbs={[{ label: "Home", href: "/" }, { label: "Shop" }]} />
      <FilterBar basePath="/shop" category={category} sort={sort} count={list.length} />
      <section aria-label="Products" className="container-wide py-12 lg:py-16">
        <ProductGrid products={list} label="Products" />
      </section>
    </>
  );
}
