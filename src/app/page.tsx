import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

import { HeroEntrance } from "@/components/motion/hero-entrance";
import { ProductArt } from "@/components/store/product-art";
import { ProductCard } from "@/components/store/product-card";
import { buttonVariants } from "@/components/ui/button";
import { collections } from "@/lib/collections";
import { cn } from "@/lib/utils";
import { demoProducts } from "@/modules/catalog/demo-products";

export default function HomePage() {
  return (
    <>
      <Hero />
      <CollectionIndex />
      <Featured />
      <GadgetMatchBand />
    </>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-title" className="container-wide pt-10 pb-16 lg:pt-16 lg:pb-24">
      <div className="grid items-end gap-10 lg:grid-cols-[1.65fr_1fr]">
        <HeroEntrance>
          <h1
            id="hero-title"
            className="display-xl text-[clamp(3rem,9.2vw,8.75rem)]"
          >
            Never stop questioning the ordinary.
          </h1>
          <p className="mt-8 max-w-md text-lg text-mute">
            A curated technology and lifestyle gadget store for India. Audio, desk setups,
            gaming, photography and the odd, well-made things in between.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/collections/audio" className={buttonVariants({ variant: "primary", size: "lg" })}>
              Browse collections
            </Link>
            <Link href="/gadget-match" className={buttonVariants({ variant: "outline", size: "lg" })}>
              Try Gadget Match
            </Link>
          </div>
        </HeroEntrance>

        <HeroEntrance delay={0.12} className="relative mx-auto grid w-full max-w-md grid-cols-2 gap-3 lg:max-w-none">
          <div className="col-span-2 aspect-[5/4] rounded-(--radius-tile) bg-lime p-8">
            <ProductArt kind="headphones" />
          </div>
          <div className="aspect-square rounded-(--radius-tile) bg-coral p-6">
            <ProductArt kind="keyboard" />
          </div>
          <div className="aspect-square rounded-(--radius-tile) bg-sand p-6">
            <ProductArt kind="camera" />
          </div>
        </HeroEntrance>
      </div>
    </section>
  );
}

function CollectionIndex() {
  return (
    <section aria-labelledby="collections-title" className="container-wide py-16 lg:py-24">
      <div className="flex items-end justify-between gap-6">
        <h2 id="collections-title" className="display-lg">
          Five ways in
        </h2>
        <p className="hidden max-w-xs text-mute md:block">
          Each collection is chosen by hand. Start where your curiosity is.
        </p>
      </div>
      <ul className="mt-10 border-t border-ink">
        {collections.map((c) => (
          <li key={c.slug} className="border-b border-ink">
            <Link
              href={`/collections/${c.slug}`}
              className="group relative flex min-h-24 items-center justify-between gap-6 overflow-hidden py-5"
            >
              {/* Colour tile slides in behind the row on hover-capable devices. */}
              <span
                aria-hidden="true"
                className="absolute inset-0 -z-10 origin-left scale-x-0 transition-transform duration-500 ease-(--ease-out-expo) [@media(hover:hover)]:group-hover:scale-x-100 group-focus-visible:scale-x-100"
                style={{ background: c.tile }}
              />
              <span className="display-md px-1 sm:px-3">{c.name}</span>
              <span className="spec hidden flex-1 text-mute md:block">{c.items.join(", ")}</span>
              <span className="hidden size-16 shrink-0 sm:block">
                <ProductArt kind={c.art} />
              </span>
              <ArrowUpRight className="mr-2 size-6 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Featured() {
  return (
    <section aria-labelledby="featured-title" className="container-wide py-16 lg:py-24">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <h2 id="featured-title" className="display-lg">
          Recently questioned
        </h2>
        <p className="spec max-w-xs text-mute">
          Placeholder listings that show how products will look. Not for sale.
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        {demoProducts.map((p) => (
          <li key={p.slug}>
            <ProductCard product={p} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function GadgetMatchBand() {
  const inputs = ["Budget ₹5,000 to ₹15,000", "Desk setup", "Wireless", "Quiet to type on"];
  return (
    <section aria-labelledby="match-title" className="on-ink bg-ink py-20 text-ivory lg:py-28">
      <div className="container-wide grid gap-12 lg:grid-cols-2 lg:items-center">
        <div>
          <h2 id="match-title" className="display-lg">
            Tell us what you need. We’ll match it.
          </h2>
          <p className="mt-6 max-w-md text-lg text-ivory/80">
            Gadget Match ranks products from our actual catalogue against your budget, how you will
            use it and the features you care about.
          </p>
          <Link
            href="/gadget-match"
            className={cn(buttonVariants({ variant: "accent", size: "lg" }), "mt-8")}
          >
            Start Gadget Match
          </Link>
        </div>
        <ul className="flex flex-wrap gap-3" aria-label="Example inputs">
          {inputs.map((t) => (
            <li
              key={t}
              className="rounded-full border border-ivory/40 px-5 py-3 font-display text-xl font-semibold"
            >
              {t}
            </li>
          ))}
          <li className="rounded-full bg-lime px-5 py-3 font-display text-xl font-semibold text-ink">
            Matches found
          </li>
        </ul>
      </div>
    </section>
  );
}
