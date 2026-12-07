import type { ArtKind } from "@/lib/collections";
import { cn } from "@/lib/utils";

/**
 * Original geometric illustrations used as stand-ins until licensed product
 * photography is sourced. Decorative: callers label the surrounding card.
 */
const INK = "#171717";
const IVORY = "#f5f2e9";

const art: Record<ArtKind, React.ReactNode> = {
  headphones: (
    <g fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round">
      <path d="M44 120V98a56 56 0 0 1 112 0v22" />
      <rect x="30" y="112" width="30" height="52" rx="14" fill={INK} />
      <rect x="140" y="112" width="30" height="52" rx="14" fill={INK} />
      <path d="M44 112v-4M156 112v-4" stroke={IVORY} strokeWidth="3" />
    </g>
  ),
  keyboard: (
    <g stroke={INK} strokeWidth="5">
      <rect x="14" y="58" width="172" height="92" rx="10" fill={INK} />
      {[0, 1, 2, 3].flatMap((r) =>
        Array.from({ length: r === 3 ? 1 : 8 }, (_, c) => (
          <rect
            key={`${r}-${c}`}
            x={r === 3 ? 52 : 26 + c * 18}
            y={70 + r * 19}
            width={r === 3 ? 96 : 14}
            height="14"
            rx="3"
            fill={IVORY}
            stroke="none"
          />
        )),
      )}
    </g>
  ),
  handheld: (
    <g>
      <rect x="12" y="64" width="176" height="82" rx="30" fill={INK} />
      <rect x="54" y="74" width="92" height="62" rx="6" fill={IVORY} />
      <circle cx="32" cy="105" r="9" fill={IVORY} />
      <circle cx="168" cy="105" r="9" fill={IVORY} />
      <path d="M26 88h12M32 82v12" stroke={IVORY} strokeWidth="3" />
    </g>
  ),
  camera: (
    <g>
      <rect x="22" y="62" width="156" height="102" rx="14" fill={INK} />
      <rect x="40" y="46" width="42" height="22" rx="5" fill={INK} />
      <circle cx="100" cy="112" r="34" fill={IVORY} />
      <circle cx="100" cy="112" r="24" fill={INK} />
      <circle cx="92" cy="104" r="6" fill={IVORY} opacity="0.7" />
      <rect x="140" y="74" width="26" height="14" rx="3" fill={IVORY} />
    </g>
  ),
  powerbank: (
    <g>
      <rect x="54" y="26" width="92" height="148" rx="18" fill={INK} />
      <rect x="70" y="44" width="60" height="8" rx="4" fill={IVORY} />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={70 + i * 16} y="150" width="12" height="8" rx="2" fill={IVORY} opacity={i < 3 ? 1 : 0.35} />
      ))}
      <circle cx="100" cy="102" r="20" fill="none" stroke={IVORY} strokeWidth="5" />
      <path d="M100 90v24M92 106l8 8 8-8" fill="none" stroke={IVORY} strokeWidth="4" strokeLinecap="round" />
    </g>
  ),
};

export function ProductArt({ kind, className }: { kind: ArtKind; className?: string }) {
  return (
    <svg
      viewBox="0 0 200 200"
      className={cn("h-full w-full drop-shadow-[0_14px_14px_rgba(23,23,23,0.18)]", className)}
      aria-hidden="true"
      focusable="false"
    >
      {art[kind]}
    </svg>
  );
}
