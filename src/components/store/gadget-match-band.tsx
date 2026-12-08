import Link from "next/link";

import { WavesBackdrop } from "@/components/motion/lazy-webgl";
import { MagnetCta } from "@/components/motion/magnet-cta";
import { MaskLines, Reveal } from "@/components/motion/reveal";
import { MatchStage } from "@/components/store/match-stage";
import { ProductCarousel } from "@/components/store/product-carousel";
import { buttonVariants } from "@/components/ui/button";
import { RENDERED_KINDS } from "@/lib/renders";
import { getAllProducts } from "@/modules/catalog/queries";

/** Gadget Match promo, in its original place near the bottom of the home page. */
export async function GadgetMatchBand() {
  const all = await getAllProducts();
  // One product per rendered kind: every tile unique, all with real 3D renders.
  const picks = RENDERED_KINDS.map((k) => all.find((p) => p.art.kind === k)).filter((p): p is NonNullable<typeof p> => !!p);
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
        <div className="mt-14 lg:mt-20">
          <ProductCarousel products={picks} label="Picked by Gadget Match" />
        </div>
      </div>
    </section>
  );
}
