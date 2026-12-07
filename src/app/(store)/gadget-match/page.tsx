import type { Metadata } from "next";

import { PageHeader, DemoNotice } from "@/components/page/page-header";
import { MatchStage } from "@/components/store/match-stage";

export const metadata: Metadata = { title: "Gadget Match" };

export default function GadgetMatchPage() {
  return (
    <>
      <PageHeader title="Gadget Match" intro="Tell us your budget, how you will use it and the features you care about. We will rank matches from our catalogue." crumbs={[{ label: "Home", href: "/" }, { label: "Gadget Match" }]} />
      <section className="container-wide pb-20">
        <DemoNotice>Preview only. Ranking and recommendations are not built yet; this shows the interaction we are designing toward.</DemoNotice>
        <div className="on-ink mt-8 rounded-(--radius-tile) bg-ink p-6 text-ivory sm:p-10">
          <MatchStage />
        </div>
      </section>
    </>
  );
}
