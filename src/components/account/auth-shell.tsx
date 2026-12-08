import { DemoNotice } from "@/components/page/page-header";
import Image from "next/image";

import { STUDIO_BG } from "@/lib/renders";

export function AuthShell({ title, intro, children, footer }: { title: string; intro: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <section className="container-wide grid gap-10 py-12 lg:grid-cols-2 lg:py-20">
      <div className="mx-auto w-full max-w-md">
        <h1 className="display-lg text-[clamp(2.5rem,5vw,4rem)]">{title}</h1>
        <p className="mt-3 text-lg text-mute">{intro}</p>
        <div className="mt-6"><DemoNotice>Demo screen. Authentication is not built yet: no account is created, nothing is sent and nothing is stored.</DemoNotice></div>
        <div className="mt-8">{children}</div>
        <div className="mt-6 text-mute">{footer}</div>
      </div>
      <div aria-hidden="true" className="hidden rounded-(--radius-tile) p-10 lg:block" style={{ background: STUDIO_BG }}>
        <div className="relative mx-auto h-full max-h-[34rem] min-h-80 max-w-md"><Image src="/renders/headphones-a.png" alt="" fill sizes="448px" className="object-contain" /></div>
      </div>
    </section>
  );
}
