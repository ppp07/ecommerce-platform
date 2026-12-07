import Image from "next/image";
import Link from "next/link";

import { CollectionGalleryLazy } from "@/components/store/photo-gallery-client";
import { WavesBackdrop } from "@/components/motion/lazy-webgl";
import { MagnetCta } from "@/components/motion/magnet-cta";
import { MaskLines, Reveal } from "@/components/motion/reveal";
import { MatchStage } from "@/components/store/match-stage";
import { buttonVariants } from "@/components/ui/button";
import { getProductBySlug } from "@/modules/catalog/queries";

const slugs = ["wireless-anc-headphones", "75-hot-swap-mechanical-keyboard", "articulating-desk-lamp"];

/** Gadget Match promo directly below the hero: the interactive stage, plus a photo gallery. */
export function GadgetMatchBand() {
  const picks = slugs.map((s) => getProductBySlug(s)).filter((p) => !!p?.images?.[0]?.src);
  const items = picks.map((p) => ({ image: p!.images![0].src!, text: p!.name }));
  return (
    <section aria-labelledby="match-title" className="on-ink relative overflow-hidden bg-[#121212] text-ivory">
      <WavesBackdrop />
      <div className="container-wide section-y relative">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:items-center">
          <div>
            <h2 id="match-title" className="display-lg text-display-lg">
              <MaskLines lines={["Tell us what", "you need.", "We’ll question", "the options."]} mode="view" />
            </h2>
            <Reveal delay={0.25} y={18}>
              <p className="mt-6 max-w-md text-lg text-ivory/80">
                Set your budget, tell us how you work and discover technology that actually fits your life.
              </p>
              <MagnetCta className="mt-8">
                <Link href="/gadget-match" className={buttonVariants({ variant: "accent", size: "lg" })}>
                  Open Gadget Match
                </Link>
              </MagnetCta>
            </Reveal>
          </div>
          <MatchStage />
        </div>

        {items.length > 0 && (
          <div className="mt-14 lg:mt-20">
            {/* md+: WebGL circular gallery (lazy). Touch/small: light snap-scroll row of the same photos. */}
            <div className="hidden md:block"><CollectionGalleryLazy items={items} /></div>
            <ul aria-label="Picked by Gadget Match" className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 md:hidden">
              {picks.map((p) => (
                <li key={p!.id} className="w-[72%] shrink-0 snap-start">
                  <Link href={`/products/${p!.slug}`} className="group block">
                    <span className="relative block aspect-[4/5] overflow-hidden rounded-(--radius-tile)">
                      <Image src={p!.images![0].src!} alt={p!.images![0].alt} fill sizes="72vw" className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                    </span>
                    <span className="mt-2 block font-display text-lg font-bold">{p!.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
