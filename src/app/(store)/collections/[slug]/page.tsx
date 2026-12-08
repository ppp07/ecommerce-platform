import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/page/page-header";
import { FilterBar } from "@/components/store/filter-bar";
import { ProductGrid } from "@/components/store/product-grid";
import { ProductVisual } from "@/components/store/product-visual";
import { collections } from "@/lib/collections";
import { STUDIO_BG } from "@/lib/renders";
import { sortProducts } from "@/modules/catalog/helpers";
import { getProductsByCollection, resolveCollection } from "@/modules/catalog/queries";
import type { Sort } from "@/modules/catalog/types";

export const dynamicParams = true;
const SORTS: Sort[] = ["featured", "newest", "price-asc", "price-desc"];

export function generateStaticParams() {
  return collections.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/collections/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  return { title: (await resolveCollection(slug))?.name ?? "Collection" };
}

export default async function CollectionPage({ params, searchParams }: PageProps<"/collections/[slug]">) {
  const { slug } = await params;
  const c = await resolveCollection(slug);
  if (!c) notFound();
  const sp = await searchParams;
  const sort = (SORTS as string[]).includes(String(sp.sort)) ? (sp.sort as Sort) : "featured";
  const inCollection = await getProductsByCollection(slug);
  const lead = inCollection[0];
  const list = sortProducts(inCollection, sort);

  return (
    <>
      <section className="container-wide grid items-center gap-8 pt-10 pb-10 lg:grid-cols-[1.4fr_1fr] lg:pt-14">
        <div>
          <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Shop", href: "/shop" }, { label: c.name }]} />
          <h1 className="display-xl mt-4 text-[clamp(3rem,8vw,7.5rem)]">{c.name}</h1>
          <p className="mt-6 max-w-md text-lg text-mute">{c.blurb}</p>
        </div>
        <div className="relative hidden aspect-[5/3] overflow-hidden rounded-(--radius-tile) lg:block" style={{ background: STUDIO_BG }}>
          <ProductVisual product={lead} sizes="40vw" priority />
        </div>
      </section>
      <FilterBar basePath={`/collections/${slug}`} sort={sort} count={list.length} showCategories={false} />
      <section aria-label={`${c.name} products`} className="container-wide py-12 lg:py-16">
        <ProductGrid products={list} label={`${c.name} products`} />
      </section>
    </>
  );
}
