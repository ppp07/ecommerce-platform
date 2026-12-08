import Link from "next/link";

import { WavesBackdrop } from "@/components/motion/lazy-webgl";
import { MagnetCta } from "@/components/motion/magnet-cta";
import { HeroStage } from "@/components/motion/hero-stage";
import { MaskLines, Reveal } from "@/components/motion/reveal";
import { Showcase } from "@/components/motion/showcase";
import { CollectionRow } from "@/components/store/collection-row";
import { GadgetMatchBand } from "@/components/store/gadget-match-band";
import { ProductCard } from "@/components/store/product-card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { collections } from "@/lib/collections";
import { getFeatured, getProductBySlug } from "@/modules/catalog/queries";

export default async function HomePage() {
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

async function Hero() {
  const product = (await getProductBySlug("wireless-anc-headphones"))!;
  return (
    <section
      aria-labelledby="hero-title"
      className="on-ink relative overflow-hidden rounded-b-[2rem] bg-[#121212] text-ivory lg:rounded-b-[3.5rem]"
    >
      {/* Dark contour-wave field: the same Waves backdrop as Gadget Match. */}
      <WavesBackdrop />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_70%_at_18%_50%,rgba(18,18,18,0.9),transparent_70%)]" />
      <div className="container-wide relative pt-8 pb-14 lg:pt-12 lg:pb-20">
        {/* One grid, two equal columns, shared gutters. The product spans both text rows and the
            text rows share leftover height equally, so headline and copy sit on the product's
            centre line. Mobile order: headline, product, copy. */}
        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2 lg:grid-rows-[auto_auto] lg:content-center lg:gap-x-12 lg:gap-y-0">
          <div className="lg:col-start-1 lg:row-start-1 lg:self-end lg:pb-7">
            <h1 id="hero-title" className="display-xl text-[clamp(2.75rem,6.6vw,6.5rem)] text-ivory">
              <MaskLines lines={["Never stop", "questioning", "the ordinary."]} delay={0.1} />
            </h1>
          </div>
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:w-full lg:max-w-[38rem] lg:justify-self-center">
            <HeroStage product={product} />
          </div>
          <div className="lg:col-start-1 lg:row-start-2 lg:self-start">
            <Reveal delay={0.55} y={20}>
              <p className="max-w-md text-lg text-ivory/75">
                A curated technology and lifestyle gadget store for India. Audio, desk setups,
                gaming, photography and the odd, well-made things in between.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <MagnetCta>
                  <Link href="/collections/audio" className={buttonVariants({ variant: "accent", size: "lg" })}>
                    Browse collections
                  </Link>
                </MagnetCta>
                <MagnetCta>
                  <Link href="/gadget-match" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "border-ivory/60 text-ivory hover:bg-ivory hover:text-ink")}>
                    Try Gadget Match
                  </Link>
                </MagnetCta>
              </div>
            </Reveal>
          </div>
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
    </section>
  );
}

async function Featured() {
  const featured = await getFeatured();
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
        {featured.map((p, i) => (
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
