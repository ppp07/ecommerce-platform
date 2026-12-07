import { useId } from "react";

import type { ArtKind } from "@/lib/collections";
import { cn } from "@/lib/utils";

/**
 * Original APORIA illustrations: stand-ins until licensed product photography
 * is sourced. Each product has two views (`a` front, `b` detail) so cards can
 * transition between them. Decorative: callers label the surrounding card.
 */
const INK = "#171717";
const INK2 = "#2a2a2a";
const IVORY = "#f5f2e9";
const PAPER = "#e8e4d4";

export type ArtVariant = "a" | "b";

type Props = { kind: ArtKind; variant?: ArtVariant; accent?: string; className?: string };

export function ProductArt({ kind, variant = "a", accent = "#e7f044", className }: Props) {
  const uid = useId().replace(/:/g, "");
  const sheen = `sheen-${uid}`;
  const mesh = `mesh-${uid}`;
  return (
    <svg
      viewBox="0 0 240 240"
      className={cn("h-full w-full", className)}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={sheen} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <pattern id={mesh} width="7" height="7" patternUnits="userSpaceOnUse">
          <circle cx="3.5" cy="3.5" r="1.3" fill="#000" opacity="0.55" />
        </pattern>
      </defs>
      <ellipse cx="120" cy="222" rx="74" ry="6" fill={INK} opacity="0.14" />
      {kind === "headphones" && (variant === "a" ? <HeadphonesA accent={accent} sheen={sheen} /> : <HeadphonesB accent={accent} sheen={sheen} mesh={mesh} />)}
      {kind === "keyboard" && (variant === "a" ? <KeyboardA accent={accent} /> : <KeyboardB accent={accent} />)}
      {kind === "handheld" && (variant === "a" ? <HandheldA accent={accent} sheen={sheen} /> : <HandheldB accent={accent} sheen={sheen} />)}
      {kind === "camera" && (variant === "a" ? <CameraA accent={accent} sheen={sheen} /> : <CameraB accent={accent} sheen={sheen} />)}
      {kind === "powerbank" && (variant === "a" ? <PowerA accent={accent} sheen={sheen} /> : <PowerB accent={accent} sheen={sheen} />)}
    </svg>
  );
}

type P = { accent: string; sheen: string };

function HeadphonesA({ accent, sheen }: P) {
  return (
    <g>
      <path d="M50 138C50 38 190 38 190 138" fill="none" stroke={INK} strokeWidth="15" strokeLinecap="round" />
      <path d="M66 128C66 62 174 62 174 128" fill="none" stroke={accent} strokeWidth="5" strokeLinecap="round" />
      {[34, 162].map((x) => (
        <g key={x}>
          <rect x={x} y="112" width="44" height="86" rx="22" fill={INK} />
          <rect x={x} y="112" width="44" height="86" rx="22" fill={`url(#${sheen})`} />
          <circle cx={x + 22} cy="155" r="13" fill={accent} />
          <circle cx={x + 22} cy="155" r="19" fill="none" stroke={IVORY} strokeOpacity="0.3" strokeWidth="2" />
        </g>
      ))}
    </g>
  );
}

function HeadphonesB({ accent, sheen, mesh }: P & { mesh: string }) {
  return (
    <g>
      <path d="M120 200C120 232 168 224 196 236" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      <circle cx="120" cy="116" r="88" fill={INK} />
      <circle cx="120" cy="116" r="88" fill={`url(#${sheen})`} />
      <circle cx="120" cy="116" r="70" fill="none" stroke={IVORY} strokeOpacity="0.18" strokeWidth="2" />
      <circle cx="120" cy="116" r="54" fill={INK2} />
      <circle cx="120" cy="116" r="54" fill={`url(#${mesh})`} />
      <circle cx="120" cy="116" r="22" fill={accent} />
      <circle cx="120" cy="116" r="8" fill={INK} />
      <path d="M62 62a76 76 0 0 1 36-22" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="4" strokeLinecap="round" />
    </g>
  );
}

function KeyboardA({ accent }: { accent: string }) {
  const rows = [0, 1, 2, 3];
  return (
    <g>
      <path d="M120 70V34" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      <rect x="14" y="66" width="212" height="132" rx="16" fill={INK} />
      <rect x="22" y="74" width="196" height="116" rx="10" fill={INK2} />
      {rows.flatMap((r) =>
        Array.from({ length: 11 }, (_, c) => {
          const isAccent = (r === 0 && c === 0) || (r === 2 && c === 10);
          return <rect key={`${r}-${c}`} x={29 + c * 17} y={81 + r * 19} width="14.5" height="15.5" rx="3" fill={isAccent ? accent : IVORY} />;
        }),
      )}
      <rect x="29" y="157" width="22" height="15.5" rx="3" fill={IVORY} />
      <rect x="55" y="157" width="22" height="15.5" rx="3" fill={accent} />
      <rect x="81" y="157" width="82" height="15.5" rx="3" fill={IVORY} />
      <rect x="167" y="157" width="22" height="15.5" rx="3" fill={IVORY} />
      <rect x="193" y="157" width="22" height="15.5" rx="3" fill={IVORY} />
    </g>
  );
}

function KeyboardB({ accent }: { accent: string }) {
  const keys = [
    [38, 58, accent],
    [126, 58, IVORY],
    [38, 138, IVORY],
    [126, 138, IVORY],
  ] as const;
  return (
    <g>
      <rect x="22" y="40" width="196" height="182" rx="18" fill={INK} />
      {keys.map(([x, y, fill], i) => (
        <g key={i}>
          <rect x={x} y={y} width="76" height="76" rx="12" fill={fill} />
          <rect x={x + 9} y={y + 7} width="58" height="52" rx="9" fill="#000" opacity="0.08" />
          <rect x={x + 9} y={y + 7} width="58" height="52" rx="9" fill="#fff" opacity="0.28" />
        </g>
      ))}
      <path d="M62 90h28M76 76v28" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      <circle cx="164" cy="96" r="14" fill="none" stroke={INK} strokeWidth="5" />
      <path d="M62 172l14-14 14 14" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M150 174h28M150 162h28" stroke={INK} strokeWidth="5" strokeLinecap="round" />
    </g>
  );
}

function HandheldA({ accent, sheen }: P) {
  return (
    <g>
      <rect x="22" y="58" width="44" height="14" rx="7" fill={INK} />
      <rect x="174" y="58" width="44" height="14" rx="7" fill={INK} />
      <rect x="8" y="66" width="224" height="116" rx="40" fill={INK} />
      <rect x="8" y="66" width="224" height="116" rx="40" fill={`url(#${sheen})`} />
      <rect x="58" y="78" width="124" height="92" rx="9" fill={INK2} />
      <rect x="64" y="84" width="112" height="80" rx="5" fill={IVORY} />
      <circle cx="146" cy="108" r="11" fill={accent} />
      <path d="M64 164v-26c14-12 26 4 40-6s28-10 40 4 20 6 32-4v32z" fill={INK} />
      <path d="M31 120h18M40 111v18" stroke={IVORY} strokeWidth="7" strokeLinecap="round" />
      <circle cx="40" cy="152" r="9" fill={INK2} stroke={IVORY} strokeOpacity="0.4" strokeWidth="2" />
      <circle cx="200" cy="152" r="9" fill={INK2} stroke={IVORY} strokeOpacity="0.4" strokeWidth="2" />
      {[
        [200, 102, accent],
        [212, 114, IVORY],
        [200, 126, IVORY],
        [188, 114, IVORY],
      ].map(([x, y, f], i) => (
        <circle key={i} cx={x as number} cy={y as number} r="6.5" fill={f as string} />
      ))}
    </g>
  );
}

function HandheldB({ accent, sheen }: P) {
  return (
    <g>
      <rect x="8" y="62" width="224" height="124" rx="42" fill={INK} />
      <rect x="8" y="62" width="224" height="124" rx="42" fill={`url(#${sheen})`} />
      <rect x="92" y="54" width="56" height="10" rx="4" fill={INK2} />
      <rect x="106" y="58" width="28" height="4" rx="2" fill={IVORY} opacity="0.7" />
      {[0, 1, 2, 3, 4].map((i) => (
        <path key={i} d={`M${34 + i * 10} 136l-6 24M${176 + i * 10} 136l-6 24`} stroke={IVORY} strokeOpacity="0.22" strokeWidth="3" strokeLinecap="round" />
      ))}
      <circle cx="120" cy="124" r="22" fill={accent} />
      <path d="M110 124h20M120 114v20" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      {[96, 104, 112, 128, 136, 144].map((x) => (
        <rect key={x} x={x} y="156" width="4" height="12" rx="2" fill={IVORY} opacity="0.35" />
      ))}
    </g>
  );
}

function CameraA({ accent, sheen }: P) {
  return (
    <g>
      <rect x="24" y="74" width="192" height="126" rx="18" fill={INK} />
      <path d="M24 92a18 18 0 0 1 18-18h156a18 18 0 0 1 18 18v28H24z" fill={PAPER} />
      <rect x="24" y="74" width="192" height="126" rx="18" fill={`url(#${sheen})`} />
      <circle cx="184" cy="62" r="10" fill={accent} />
      <rect x="38" y="84" width="34" height="20" rx="4" fill={INK} />
      <rect x="43" y="89" width="24" height="10" rx="2" fill={IVORY} />
      <rect x="150" y="84" width="40" height="22" rx="4" fill={INK} />
      <circle cx="120" cy="150" r="46" fill={INK2} />
      <circle cx="120" cy="150" r="38" fill="#0e0e0e" stroke={IVORY} strokeOpacity="0.55" strokeWidth="3" />
      <circle cx="120" cy="150" r="27" fill="#1d1d1d" stroke={accent} strokeWidth="3" />
      <circle cx="120" cy="150" r="13" fill="#2b3a4a" />
      <circle cx="112" cy="142" r="6" fill="#fff" opacity="0.75" />
    </g>
  );
}

function CameraB({ accent, sheen }: P) {
  return (
    <g>
      <g transform="rotate(-6 116 100)">
        <rect x="62" y="22" width="112" height="136" rx="6" fill={IVORY} stroke={INK} strokeOpacity="0.15" strokeWidth="2" />
        <rect x="72" y="32" width="92" height="92" rx="3" fill={accent} />
        <circle cx="136" cy="62" r="13" fill={IVORY} />
        <path d="M72 124v-26c16-14 28 6 46-6s30-8 46 6v26z" fill={INK} />
      </g>
      <rect x="18" y="150" width="204" height="72" rx="16" fill={INK} />
      <rect x="18" y="150" width="204" height="72" rx="16" fill={`url(#${sheen})`} />
      <rect x="40" y="146" width="160" height="8" rx="4" fill={INK2} />
      <circle cx="120" cy="190" r="22" fill={INK2} stroke={IVORY} strokeOpacity="0.5" strokeWidth="2" />
      <circle cx="120" cy="190" r="12" fill="#2b3a4a" />
      <circle cx="198" cy="172" r="6" fill={accent} />
    </g>
  );
}

function PowerA({ accent, sheen }: P) {
  return (
    <g>
      <rect x="70" y="14" width="100" height="204" rx="22" fill={INK} />
      <rect x="70" y="124" width="100" height="30" fill={accent} />
      <rect x="70" y="14" width="100" height="204" rx="22" fill={`url(#${sheen})`} />
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cx={96 + i * 16} cy="44" r="4.5" fill={IVORY} opacity={i < 3 ? 1 : 0.3} />
      ))}
      <rect x="90" y="68" width="60" height="40" rx="7" fill={INK2} />
      <path d="M100 96l8-12 8 8 8-14 10 18" fill="none" stroke={accent} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="102" y="196" width="36" height="9" rx="4.5" fill={INK2} stroke={IVORY} strokeOpacity="0.35" />
    </g>
  );
}

function PowerB({ accent, sheen }: P) {
  return (
    <g>
      <path d="M186 118C226 118 232 168 196 184S118 218 92 200" fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" />
      <rect x="78" y="188" width="26" height="22" rx="5" fill={INK} transform="rotate(30 91 199)" />
      <rect x="24" y="78" width="164" height="80" rx="22" fill={INK} />
      <rect x="112" y="78" width="26" height="80" fill={accent} />
      <rect x="24" y="78" width="164" height="80" rx="22" fill={`url(#${sheen})`} />
      <rect x="170" y="108" width="22" height="20" rx="5" fill={INK2} />
      {[0, 1, 2].map((i) => (
        <circle key={i} cx={48 + i * 16} cy="118" r="4.5" fill={IVORY} opacity={i < 2 ? 1 : 0.3} />
      ))}
    </g>
  );
}
