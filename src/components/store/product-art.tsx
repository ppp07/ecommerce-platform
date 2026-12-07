import { useId } from "react";

import { artSvgInner, artViewBox, type ArtKind, type ArtTone, type ArtVariant } from "@/lib/art-svg";
import { cn } from "@/lib/utils";

export type { ArtKind, ArtTone, ArtVariant };

type Props = { kind: ArtKind; variant?: ArtVariant; accent?: string; tone?: ArtTone; className?: string };

/**
 * Temporary original product art (see lib/art-svg.ts). Decorative: callers label the
 * surrounding card. Swap for licensed/self-shot photography via ProductImage when available.
 */
export function ProductArt({ kind, variant = "a", accent = "#e7f044", tone = "ink", className }: Props) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg
      viewBox={artViewBox(kind, variant)}
      className={cn("h-full w-full", className)}
      aria-hidden="true"
      focusable="false"
      // Static, first-party markup generated from constants; never user input.
      dangerouslySetInnerHTML={{ __html: artSvgInner(kind, variant, accent, tone, uid) }}
    />
  );
}
