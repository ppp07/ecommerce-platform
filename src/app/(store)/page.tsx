import Link from "next/link";

import { CollectionGallery, WavesBackdrop } from "@/components/motion/lazy-webgl";
import { MagnetCta } from "@/components/motion/magnet-cta";
import { HeroStage } from "@/components/motion/hero-stage";
import { MaskLines, Reveal } from "@/components/motion/reveal";
import { Showcase } from "@/components/motion/showcase";
import { CollectionRow } from "@/components/store/collection-row";
import { MatchStage } from "@/components/store/match-stage";
import { ProductCard } from "@/components/store/product-card";
import { buttonVariants } from "@/components/ui/button";
import { collections } from "@/lib/collections";
import { getFeatured } from "@/modules/catalog/queries";

export default function HomePage() {
  return (
    <>
      <Hero />
      <Showcase />
      <CollectionIndex />
      <Featured />
      <GadgetMatchBand />
    </>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-title" className="container-wide pt-8 pb-16 lg:pt-12 lg:pb-20">
      {/* Mobile order: headline, product, copy. Desktop: copy column left, product right. */}
      <div className="grid gap-x-8 gap-y-8 lg:grid-cols-[1.2fr_1fr] lg:grid-rows-[auto_1fr] lg:items-start">
        <div className="lg:col-start-1 lg:row-start-1">
          <h1 id="hero-title" className="display-xl text-[clamp(3rem,7.2vw,7rem)]">
            <MaskLines lines={["Never stop", "questioning", "the ordinary."]} delay={0.1} />
          </h1>
        </div>
        <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center">
          <HeroStage />
        </div>
        <div className="lg:col-start-1 lg:row-start-2">
          <Reveal delay={0.55} y={20}>
            <p className="max-w-md text-lg text-mute">
              A curated technology and lifestyle gadget store for India. Audio, desk setups,
              gaming, photography and the odd, well-made things in between.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <MagnetCta>
                <Link href="/collections/audio" className={buttonVariants({ variant: "primary", size: "lg" })}>
                  Browse collections
                </Link>
              </MagnetCta>
              <MagnetCta>
                <Link href="/gadget-match" className={buttonVariants({ variant: "outline", size: "lg" })}>
                  Try Gadget Match
                </Link>
              </MagnetCta>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function CollectionIndex() {
  return (
    <section aria-labelledby="collections-title" className="container-wide section-y">
      <div className="flex items-end justify-between gap-6">
        <h2 id="collections-title" className="display-lg text-display-lg">
          <MaskLines lines={["Five ways in"]} mode="view" />
        </h2>
        <p className="hidden max-w-xs text-mute md:block">
          Each collection is chosen by hand. Start where your curiosity is.
        </p>
      </div>
      <ul className="mt-10 border-t border-ink">
        {collections.map((c) => (
          <li key={c.slug} className="border-b border-ink">
            <CollectionRow collection={c} />
          </li>
        ))}
      </ul>
      <div className="mt-10 hidden md:block"><CollectionGallery /></div>
    </section>
  );
}

function Featured() {
  return (
    <section aria-labelledby="featured-title" className="container-wide section-y">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <h2 id="featured-title" className="display-lg text-display-lg">
          <MaskLines lines={["Recently questioned"]} mode="view" />
        </h2>
        <p className="spec max-w-xs text-mute">
          Demonstration listings that show how products will look. Not for sale.
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-x-5 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
        {getFeatured().map((p, i) => (
          <li key={p.slug} className="h-full">
            <Reveal delay={i * 0.09} className="h-full">
              <ProductCard product={p} />
            </Reveal>
          </li>
        ))}
      </ul>
    </section>
  );
}

function GadgetMatchBand() {
  return (
    <section aria-labelledby="match-title" className="on-ink relative overflow-hidden bg-ink py-20 text-ivory lg:py-28">
      <WavesBackdrop />
      <div className="container-wide relative grid gap-14 lg:grid-cols-2 lg:items-center">
        <div>
          <h2 id="match-title" className="display-lg text-display-lg">
            <MaskLines lines={["Tell us what", "you need. We’ll", "match it."]} mode="view" />
          </h2>
          <Reveal delay={0.3} y={18}>
            <p className="mt-6 max-w-md text-lg text-ivory/80">
              Gadget Match ranks products from our actual catalogue against your budget, how you will
              use it and the features you care about.
            </p>
            <MagnetCta className="mt-8">
              <Link href="/gadget-match" className={buttonVariants({ variant: "accent", size: "lg" })}>
                Start Gadget Match
              </Link>
            </MagnetCta>
          </Reveal>
        </div>
        <MatchStage />
      </div>
    </section>
  );
}
