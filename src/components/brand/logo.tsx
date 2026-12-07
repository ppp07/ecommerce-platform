import Link from "next/link";
import { cn } from "@/lib/utils";

/** Wordmark: the “?” in APORIA's questioning spirit is the lime dot. */
export function Logo({ className, tone = "ink" }: { className?: string; tone?: "ink" | "ivory" }) {
  return (
    <Link
      href="/"
      aria-label="APORIA, home"
      translate="no"
      className={cn(
        "inline-flex min-h-11 items-center font-display text-[1.6rem] leading-none font-extrabold tracking-[-0.04em]",
        tone === "ivory" ? "text-ivory" : "text-ink",
        className,
      )}
      style={{ fontVariationSettings: '"wdth" 85' }}
    >
      APORIA
      <span aria-hidden="true" className="ml-0.5 inline-block size-2 rounded-full bg-coral" />
    </Link>
  );
}
