import Link from "next/link";

import { collections } from "@/lib/collections";
import { cn } from "@/lib/utils";
import type { Sort } from "@/modules/catalog/types";

const SORTS: { value: Sort; label: string }[] = [
  { value: "featured", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
];

const chip = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm transition-colors";

/** URL-driven filters: every state is a shareable link and works without JS. */
export function FilterBar({ basePath, category, sort, count, showCategories = true }: { basePath: string; category?: string; sort: Sort; count: number; showCategories?: boolean }) {
  const href = (c: string | undefined, s: Sort) => {
    const q = new URLSearchParams();
    if (c) q.set("category", c);
    if (s !== "featured") q.set("sort", s);
    const str = q.toString();
    return str ? `${basePath}?${str}` : basePath;
  };
  return (
    <div className="container-wide flex flex-col gap-4 border-y border-line py-4 lg:flex-row lg:items-center lg:justify-between">
      {showCategories && (
        <nav aria-label="Filter by collection" className="flex flex-wrap gap-2">
          <Link href={href(undefined, sort)} aria-current={!category ? "true" : undefined} className={cn(chip, !category ? "border-ink bg-ink text-ivory" : "border-line hover:bg-sand")}>All</Link>
          {collections.map((c) => (
            <Link key={c.slug} href={href(c.slug, sort)} aria-current={category === c.slug ? "true" : undefined} className={cn(chip, category === c.slug ? "border-ink bg-ink text-ivory" : "border-line hover:bg-sand")}>
              {c.name}
            </Link>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="spec text-mute" role="status">{count} {count === 1 ? "product" : "products"}</p>
        <nav aria-label="Sort products" className="flex flex-wrap gap-1">
          {SORTS.map((s) => (
            <Link key={s.value} href={href(category, s.value)} aria-current={sort === s.value ? "true" : undefined} className={cn("inline-flex min-h-11 items-center rounded-full px-3 text-sm", sort === s.value ? "bg-sand font-medium" : "text-mute hover:bg-sand")}>
              {s.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
