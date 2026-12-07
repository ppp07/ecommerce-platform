import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ProductArt } from "@/components/store/product-art";
import { collections, getCollection } from "@/lib/collections";

export const dynamicParams = false;

export function generateStaticParams() {
  return collections.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/collections/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const c = getCollection(slug);
  return { title: c?.name ?? "Collection" };
}

export default async function CollectionPage({ params }: PageProps<"/collections/[slug]">) {
  const { slug } = await params;
  const c = getCollection(slug);
  if (!c) notFound();
  return (
    <section className="container-wide grid items-center gap-10 py-16 lg:grid-cols-[1.4fr_1fr] lg:py-24">
      <div>
        <h1 className="display-xl text-[clamp(3rem,9vw,8rem)]">{c.name}</h1>
        <p className="mt-6 max-w-md text-lg text-mute">{c.blurb}</p>
        <p className="spec mt-8 text-mute">
          The catalogue, filters and sorting for this collection arrive in the next milestone.
        </p>
      </div>
      <div className="aspect-square rounded-(--radius-tile) p-12" style={{ background: c.tile }}>
        <ProductArt kind={c.art} />
      </div>
    </section>
  );
}
