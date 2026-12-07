import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/page/page-header";
import { FilterBar } from "@/components/store/filter-bar";
import { ProductArt } from "@/components/store/product-art";
import { ProductGrid } from "@/components/store/product-grid";
import { collections, getCollection } from "@/lib/collections";
import { getProductsByCollection, sortProducts } from "@/modules/catalog/queries";
import type { Sort } from "@/modules/catalog/types";

export const dynamicParams = false;
const SORTS: Sort[] = ["featured", "newest", "price-asc", "price-desc"];

export function generateStaticParams() {
  return collections.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/collections/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  return { title: getCollection(slug)?.name ?? "Collection" };
}

export default async function CollectionPage({ params, searchParams }: PageProps<"/collections/[slug]">) {
  const { slug } = await params;
  const c = getCollection(slug);
  if (!c) notFound();
  const sp = await searchParams;
  const sort = (SORTS as string[]).includes(String(sp.sort)) ? (sp.sort as Sort) : "featured";
  const list = sortProducts(getProductsByCollection(slug), sort);

  return (
    <>
      <section className="container-wide grid items-center gap-8 pt-10 pb-10 lg:grid-cols-[1.4fr_1fr] lg:pt-14">
        <div>
          <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Shop", href: "/shop" }, { label: c.name }]} />
          <h1 className="display-xl mt-4 text-[clamp(3rem,8vw,7.5rem)]">{c.name}</h1>
          <p className="mt-6 max-w-md text-lg text-mute">{c.blurb}</p>
        </div>
        <div className="hidden aspect-[5/3] rounded-(--radius-tile) p-8 lg:block" style={{ background: c.tile }}>
          <ProductArt kind={c.art} accent={c.accent} />
        </div>
      </section>
      <FilterBar basePath={`/collections/${slug}`} sort={sort} count={list.length} showCategories={false} />
      <section aria-label={`${c.name} products`} className="container-wide py-12 lg:py-16">
        <ProductGrid products={list} label={`${c.name} products`} />
      </section>
    </>
  );
}
