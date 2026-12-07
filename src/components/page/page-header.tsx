import Link from "next/link";
import { ChevronRight } from "lucide-react";

export type Crumb = { label: string; href?: string };

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="spec text-mute">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((c, i) => (
          <li key={c.label} className="flex items-center gap-1">
            {c.href ? <Link href={c.href} className="inline-flex min-h-6 items-center underline-offset-4 hover:underline">{c.label}</Link> : <span aria-current="page" className="text-ink">{c.label}</span>}
            {i < items.length - 1 && <ChevronRight className="size-3" aria-hidden="true" />}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function PageHeader({ title, intro, crumbs, children }: { title: string; intro?: string; crumbs?: Crumb[]; children?: React.ReactNode }) {
  return (
    <header className="container-wide pt-10 pb-8 lg:pt-14">
      {crumbs && <Breadcrumbs items={crumbs} />}
      <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="display-lg text-display-lg">{title}</h1>
          {intro && <p className="mt-4 max-w-xl text-lg text-mute">{intro}</p>}
        </div>
        {children}
      </div>
    </header>
  );
}

/** Clear labelling of anything that is sample data in this milestone. */
export function DemoNotice({ children }: { children: React.ReactNode }) {
  return (
    <p role="note" className="spec rounded-(--radius-card) border border-ink bg-lime px-4 py-3 text-ink">
      {children}
    </p>
  );
}
