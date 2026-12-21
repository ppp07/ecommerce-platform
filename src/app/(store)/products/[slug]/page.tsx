import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Reveal } from "@/components/motion/reveal";
import { Breadcrumbs, DemoNotice } from "@/components/page/page-header";
import { BuyBox } from "@/components/store/buy-box";
import { Price } from "@/components/store/price";
import { ProductGallery } from "@/components/store/product-gallery";
import { ProductGrid } from "@/components/store/product-grid";
import { badgesFor } from "@/modules/catalog/helpers";
import { getProductBySlug, relatedProducts, resolveCollection } from "@/modules/catalog/queries";

// No generateStaticParams, on purpose: the catalogue is runtime data (see loadCatalogue), so every slug renders on request
// and nothing is pre-rendered at build (that would need a live, seeded database: Day 37 F1). An empty generateStaticParams
// would NOT do: Next then treats the route as ISR and the first request fails with DYNAMIC_SERVER_USAGE.

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = await getProductBySlug(slug);
  return { title: p ? `${p.name} (demo listing)` : "Product", description: p?.tagline };
}

export default async function ProductPage({ params }: PageProps<"/products/[slug]">) {
  const { slug } = await params;
  const p = await getProductBySlug(slug);
  if (!p) notFound();
  const c = (await resolveCollection(p.collection))!;
  const badges = badgesFor(p);
  const saving = p.compareAtPaise ? Math.round((1 - p.pricePaise / p.compareAtPaise) * 100) : 0;

  return (
    <>
      <div className="container-wide pt-8">
        <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Shop", href: "/shop" }, { label: c.name, href: `/collections/${c.slug}` }, { label: p.name }]} />
      </div>
      <section className="container-wide grid gap-10 py-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:py-12">
        <Reveal y={16}>
          <ProductGallery product={p} />
        </Reveal>
        <div className="flex flex-col gap-6">
          <div>
            <p className="spec text-mute">{p.brand} · SKU {p.sku}</p>
            <h1 className="display-lg mt-2 text-[clamp(2.25rem,4.4vw,3.75rem)]">{p.name}</h1>
            <p className="mt-3 text-lg text-mute">{p.tagline}</p>
            {badges.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2" aria-label="Badges">
                {badges.map((b) => <li key={b} className="spec rounded-full bg-lime px-3 py-1 text-ink">{b}</li>)}
              </ul>
            )}
          </div>
          <div className="flex flex-wrap items-baseline gap-3">
            <Price paise={p.pricePaise} className="text-3xl" />
            {p.compareAtPaise && (
              <>
                <Price paise={p.compareAtPaise} className="text-lg text-mute line-through" />
                <span className="spec rounded-full bg-coral px-2.5 py-1 text-ink">Save {saving}%</span>
              </>
            )}
          </div>
          <p className="spec -mt-3 text-mute">Inclusive of GST.</p>
          <BuyBox product={p} />
          <DemoNotice>Demonstration listing. {p.brand} is a fictional brand and this product is not real inventory. APORIA is not an authorised reseller of any brand.</DemoNotice>
          <p className="max-w-prose text-lg">{p.description}</p>
          <ul className="spec flex flex-wrap gap-x-4 gap-y-1">
            {p.highlights.map((h) => <li key={h} className="before:mr-2 before:content-['+']">{h}</li>)}
          </ul>
        </div>
      </section>
      <section aria-labelledby="specs-title" className="container-wide py-12">
        <h2 id="specs-title" className="display-md text-display-md">Specifications</h2>
        <dl className="mt-6 max-w-3xl divide-y divide-line border-y border-line">
          {p.specs.map((s) => (
            <div key={s.label} className="grid gap-1 py-3 sm:grid-cols-[14rem_1fr]">
              <dt className="spec text-mute">{s.label}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="related-title" className="container-wide py-12 lg:py-16">
        <h2 id="related-title" className="display-md mb-8 text-display-md">You might also like</h2>
        <ProductGrid products={await relatedProducts(p, 4)} label="Related products" />
      </section>
    </>
  );
}
