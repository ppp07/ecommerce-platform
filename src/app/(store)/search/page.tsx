import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/page/page-header";
import { ProductGrid } from "@/components/store/product-grid";
import { Recommendations } from "@/components/store/recommendations";
import { collections } from "@/lib/collections";
import { searchProducts } from "@/modules/catalog/queries";

export const metadata: Metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 80);
  const results = q ? await searchProducts(q) : [];

  return (
    <>
      <PageHeader title={q ? `Results for “${q}”` : "Search"} intro={q ? undefined : "Search by product, brand or feature."} crumbs={[{ label: "Home", href: "/" }, { label: "Search" }]} />
      <section className="container-wide pb-16">
        <form action="/search" method="get" role="search" className="mb-10 flex max-w-xl gap-2">
          <label htmlFor="search-page-q" className="sr-only">Search products</label>
          <input id="search-page-q" name="q" type="search" defaultValue={q} autoComplete="off" placeholder="Try “keyboard” or “wireless”…" className="min-h-12 flex-1 rounded-full border border-ink bg-transparent px-5 outline-offset-4 placeholder:text-mute" />
          <button type="submit" className="inline-flex min-h-12 items-center rounded-full bg-ink px-6 font-medium text-ivory hover:bg-[#2c2c2c]">Search</button>
        </form>
        {q && results.length > 0 && (
          <>
            <p className="spec mb-6 text-mute" role="status">{results.length} {results.length === 1 ? "result" : "results"}</p>
            <ProductGrid products={results} label="Search results" />
          </>
        )}
        {q && results.length === 0 && (
          <div className="max-w-xl">
            <h2 className="display-md text-display-md">No matches for “{q}”.</h2>
            <p className="mt-3 text-mute">Check the spelling, try a broader word like “speaker”, or browse a collection.</p>
            <ul className="mt-5 flex flex-wrap gap-2" aria-label="Collections">
              {collections.map((c) => (
                <li key={c.slug}><Link href={`/collections/${c.slug}`} className="inline-flex min-h-11 items-center rounded-full border border-line px-4 hover:bg-sand">{c.name}</Link></li>
              ))}
            </ul>
          </div>
        )}
        {!q && <Recommendations />}
      </section>
    </>
  );
}
