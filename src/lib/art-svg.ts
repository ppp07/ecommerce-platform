/**
 * APORIA product art: original vector "renders" generated from one source.
 * Used (a) inline by <ProductArt> and (b) as data-URL textures for the gallery.
 *
 * These are TEMPORARY stand-ins for licensed or self-shot product photography.
 * Self-contained: no imports, so it can also be run from Node scripts.
 */
export type ArtKind =
  | "headphones" | "earbuds" | "speaker" | "microphone"
  | "keyboard" | "mouse" | "lamp"
  | "handheld" | "controller"
  | "camera" | "lens"
  | "powerbank" | "charger" | "watch";

export type ArtVariant = "a" | "b";
export type ArtTone = "ink" | "ivory";

type Pal = { body: string; body2: string; detail: string; accent: string; sheen: string; mesh: string };

const rect = (x: number, y: number, w: number, h: number, rx: number, fill: string, extra = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;
const circ = (cx: number, cy: number, r: number, fill: string, extra = "") =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" ${extra}/>`;
const path = (d: string, fill: string, extra = "") => `<path d="${d}" fill="${fill}" ${extra}/>`;
const line = (d: string, stroke: string, w: number, extra = "") =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;

function palette(tone: ArtTone, accent: string, uid: string): Pal {
  return tone === "ink"
    ? { body: "#171717", body2: "#2a2a2a", detail: "#f5f2e9", accent, sheen: `url(#sheen-${uid})`, mesh: `url(#mesh-${uid})` }
    : { body: "#ebe7d9", body2: "#d6d0bc", detail: "#1b1b1b", accent, sheen: `url(#sheen-${uid})`, mesh: `url(#mesh-${uid})` };
}

const draw: Record<ArtKind, (p: Pal, v: ArtVariant) => string> = {
  headphones: (p, v) =>
    v === "a"
      ? line("M50 138C50 38 190 38 190 138", p.body, 15) +
        line("M66 128C66 62 174 62 174 128", p.accent, 5) +
        [34, 162].map((x) => rect(x, 112, 44, 86, 22, p.body) + rect(x, 112, 44, 86, 22, p.sheen) + circ(x + 22, 155, 13, p.accent) + circ(x + 22, 155, 19, "none", `stroke="${p.detail}" stroke-opacity=".3" stroke-width="2"`)).join("")
      : line("M120 200C120 232 168 224 196 236", p.body, 5) +
        circ(120, 116, 88, p.body) + circ(120, 116, 88, p.sheen) +
        circ(120, 116, 70, "none", `stroke="${p.detail}" stroke-opacity=".18" stroke-width="2"`) +
        circ(120, 116, 54, p.body2) + circ(120, 116, 54, p.mesh) + circ(120, 116, 22, p.accent) + circ(120, 116, 8, p.body) +
        line("M62 62a76 76 0 0 1 36-22", "#fff", 4, `stroke-opacity=".35"`),
  earbuds: (p) =>
    rect(62, 126, 116, 84, 36, p.body) + rect(62, 126, 116, 84, 36, p.sheen) + line("M66 156h108", p.detail, 2, `stroke-opacity=".25"`) +
    circ(120, 186, 5, p.accent) +
    [96, 144].map((x, i) => `<g transform="rotate(${i ? 12 : -12} ${x} 92)">` + rect(x - 7, 82, 14, 56, 7, p.body2) + circ(x, 70, 21, p.body) + circ(x, 70, 21, p.sheen) + circ(x + (i ? 6 : -6), 74, 8, p.accent) + `</g>`).join(""),
  speaker: (p) =>
    rect(60, 28, 120, 178, 30, p.body) + rect(60, 28, 120, 178, 30, p.sheen) +
    rect(70, 38, 100, 158, 22, p.body2) + rect(70, 38, 100, 158, 22, p.mesh, `opacity=".9"`) +
    circ(120, 150, 38, p.body) + circ(120, 150, 38, "none", `stroke="${p.accent}" stroke-width="5"`) + circ(120, 150, 22, p.body2) + circ(120, 150, 8, p.detail, `opacity=".5"`) +
    circ(120, 80, 14, p.body) + circ(120, 80, 14, "none", `stroke="${p.detail}" stroke-opacity=".4" stroke-width="2"`) +
    [100, 120, 140].map((x) => circ(x, 52, 3.5, p.detail, `opacity=".7"`)).join(""),
  microphone: (p) =>
    line("M70 92v40a50 50 0 0 0 100 0V92", p.body2, 6) +
    rect(92, 24, 56, 104, 28, p.body) + rect(92, 24, 56, 104, 28, p.mesh) + rect(92, 24, 56, 104, 28, p.sheen) +
    rect(88, 112, 64, 14, 7, p.accent) + rect(112, 138, 16, 44, 4, p.body2) +
    `<ellipse cx="120" cy="198" rx="52" ry="13" fill="${p.body}"/>` + `<ellipse cx="120" cy="194" rx="52" ry="11" fill="${p.sheen}"/>`,
  keyboard: (p, v) =>
    v === "a"
      ? line("M120 70V34", p.body, 5) + rect(14, 66, 212, 132, 16, p.body) + rect(22, 74, 196, 116, 10, p.body2) +
        [0, 1, 2, 3].flatMap((r) => Array.from({ length: 11 }, (_, c) => rect(29 + c * 17, 81 + r * 19, 14.5, 15.5, 3, (r === 0 && c === 0) || (r === 2 && c === 10) ? p.accent : p.detail))).join("") +
        rect(29, 157, 22, 15.5, 3, p.detail) + rect(55, 157, 22, 15.5, 3, p.accent) + rect(81, 157, 82, 15.5, 3, p.detail) + rect(167, 157, 22, 15.5, 3, p.detail) + rect(193, 157, 22, 15.5, 3, p.detail)
      : rect(22, 40, 196, 182, 18, p.body) +
        ([[38, 58, p.accent], [126, 58, p.detail], [38, 138, p.detail], [126, 138, p.detail]] as const).map(([x, y, f]) => rect(x, y, 76, 76, 12, f) + rect(x + 9, y + 7, 58, 52, 9, "#fff", `opacity=".28"`) + rect(x + 9, y + 7, 58, 52, 9, "#000", `opacity=".06"`)).join("") +
        line("M62 90h28M76 76v28", p.body, 5) + circ(164, 96, 14, "none", `stroke="${p.body}" stroke-width="5"`) + line("M62 172l14-14 14 14", p.body, 5) + line("M150 174h28M150 162h28", p.body, 5),
  mouse: (p) =>
    path("M120 22C162 22 180 70 180 128C180 184 160 218 120 218C80 218 60 184 60 128C60 70 78 22 120 22Z", p.body) +
    path("M120 22C162 22 180 70 180 128C180 184 160 218 120 218C80 218 60 184 60 128C60 70 78 22 120 22Z", p.sheen) +
    line("M120 24V108", p.detail, 2.5, `stroke-opacity=".3"`) + line("M62 112Q120 124 178 112", p.detail, 2.5, `stroke-opacity=".3"`) +
    rect(113, 52, 14, 34, 7, p.accent) + rect(52, 122, 14, 34, 7, p.body2),
  lamp: (p) =>
    rect(48, 204, 80, 12, 6, p.body) + line("M88 204L122 124L168 74", p.body2, 8) +
    circ(122, 124, 9, p.detail, `stroke="${p.body}" stroke-width="3"`) + circ(88, 204, 7, p.detail, `stroke="${p.body}" stroke-width="3"`) +
    path("M150 44L214 22L222 62L162 92Z", p.accent, `opacity=".28"`) + path("M146 58L210 34L220 74L156 98Z", p.body) + path("M146 58L210 34L220 74L156 98Z", p.sheen) +
    path("M158 98L220 74L238 150L150 150Z", p.accent, `opacity=".22"`),
  handheld: (p, v) =>
    v === "a"
      ? rect(22, 58, 44, 14, 7, p.body) + rect(174, 58, 44, 14, 7, p.body) + rect(8, 66, 224, 116, 40, p.body) + rect(8, 66, 224, 116, 40, p.sheen) +
        rect(58, 78, 124, 92, 9, p.body2) + rect(64, 84, 112, 80, 5, "#f5f2e9") + circ(146, 108, 11, p.accent) + path("M64 164v-26c14-12 26 4 40-6s28-10 40 4 20 6 32-4v32z", "#171717") +
        line("M31 120h18M40 111v18", p.detail, 7) + circ(40, 152, 9, p.body2, `stroke="${p.detail}" stroke-opacity=".4" stroke-width="2"`) + circ(200, 152, 9, p.body2, `stroke="${p.detail}" stroke-opacity=".4" stroke-width="2"`) +
        ([[200, 102, p.accent], [212, 114, p.detail], [200, 126, p.detail], [188, 114, p.detail]] as const).map(([x, y, f]) => circ(x, y, 6.5, f)).join("")
      : rect(8, 62, 224, 124, 42, p.body) + rect(8, 62, 224, 124, 42, p.sheen) + rect(92, 54, 56, 10, 4, p.body2) + rect(106, 58, 28, 4, 2, p.detail, `opacity=".7"`) +
        [0, 1, 2, 3, 4].map((i) => line(`M${34 + i * 10} 136l-6 24M${176 + i * 10} 136l-6 24`, p.detail, 3, `stroke-opacity=".22"`)).join("") +
        circ(120, 124, 22, p.accent) + line("M110 124h20M120 114v20", p.body, 5) +
        [96, 104, 112, 128, 136, 144].map((x) => rect(x, 156, 4, 12, 2, p.detail, `opacity=".35"`)).join(""),
  controller: (p) =>
    path("M40 104c0-28 22-42 48-42h64c26 0 48 14 48 42l14 76c3 20-18 30-32 16l-24-28H82l-24 28c-14 14-35 4-32-16z", p.body) +
    path("M40 104c0-28 22-42 48-42h64c26 0 48 14 48 42l14 76c3 20-18 30-32 16l-24-28H82l-24 28c-14 14-35 4-32-16z", p.sheen) +
    circ(80, 104, 17, p.body2, `stroke="${p.detail}" stroke-opacity=".35" stroke-width="2"`) + circ(80, 104, 9, p.detail, `opacity=".5"`) +
    path("M98 138h12v-12h12v12h12v12h-12v12h-12v-12H98z", p.detail, `opacity=".9"`) +
    circ(162, 140, 17, p.body2, `stroke="${p.detail}" stroke-opacity=".35" stroke-width="2"`) +
    ([[176, 96, p.accent], [190, 108, p.detail], [176, 120, p.detail], [162, 108, p.detail]] as const).map(([x, y, f]) => circ(x, y, 7, f)).join("") +
    circ(120, 96, 6, p.accent),
  camera: (p, v) =>
    v === "a"
      ? rect(24, 74, 192, 126, 18, p.body) + path("M24 92a18 18 0 0 1 18-18h156a18 18 0 0 1 18 18v28H24z", p.body === "#171717" ? "#e8e4d4" : "#c9c3ad") + rect(24, 74, 192, 126, 18, p.sheen) +
        circ(184, 62, 10, p.accent) + rect(38, 84, 34, 20, 4, p.body) + rect(43, 89, 24, 10, 2, p.detail) + rect(150, 84, 40, 22, 4, p.body) +
        circ(120, 150, 46, p.body2) + circ(120, 150, 38, "#0e0e0e", `stroke="${p.detail}" stroke-opacity=".55" stroke-width="3"`) + circ(120, 150, 27, "#1d1d1d", `stroke="${p.accent}" stroke-width="3"`) + circ(120, 150, 13, "#2b3a4a") + circ(112, 142, 6, "#fff", `opacity=".75"`)
      : `<g transform="rotate(-6 116 100)">` + rect(62, 22, 112, 136, 6, "#f5f2e9", `stroke="#171717" stroke-opacity=".15" stroke-width="2"`) + rect(72, 32, 92, 92, 3, p.accent) + circ(136, 62, 13, "#f5f2e9") + path("M72 124v-26c16-14 28 6 46-6s30-8 46 6v26z", "#171717") + `</g>` +
        rect(18, 150, 204, 72, 16, p.body) + rect(18, 150, 204, 72, 16, p.sheen) + rect(40, 146, 160, 8, 4, p.body2) + circ(120, 190, 22, p.body2, `stroke="${p.detail}" stroke-opacity=".5" stroke-width="2"`) + circ(120, 190, 12, "#2b3a4a") + circ(198, 172, 6, p.accent),
  lens: (p) =>
    rect(18, 100, 20, 52, 5, p.detail === "#f5f2e9" ? "#cfcab6" : "#9b9684") + rect(36, 78, 132, 96, 12, p.body) + rect(36, 78, 132, 96, 12, p.sheen) +
    [52, 62, 72].map((x) => line(`M${x} 84v84`, p.detail, 2, `stroke-opacity=".18"`)).join("") + rect(108, 78, 8, 96, 0, p.accent) +
    [124, 132, 140, 148].map((x) => line(`M${x} 82v88`, p.detail, 3, `stroke-opacity=".25"`)).join("") +
    `<ellipse cx="170" cy="126" rx="16" ry="50" fill="${p.body2}"/>` + `<ellipse cx="174" cy="126" rx="11" ry="40" fill="#0e0e0e" stroke="${p.detail}" stroke-opacity=".5" stroke-width="2"/>` + `<ellipse cx="177" cy="116" rx="4" ry="14" fill="#fff" opacity=".5"/>` + `<ellipse cx="174" cy="126" rx="5" ry="22" fill="#2b3a4a"/>`,
  powerbank: (p, v) =>
    v === "a"
      ? rect(70, 14, 100, 204, 22, p.body) + rect(70, 124, 100, 30, 0, p.accent) + rect(70, 14, 100, 204, 22, p.sheen) +
        [0, 1, 2, 3].map((i) => circ(96 + i * 16, 44, 4.5, p.detail, `opacity="${i < 3 ? 1 : 0.3}"`)).join("") +
        rect(90, 68, 60, 40, 7, p.body2) + line("M100 96l8-12 8 8 8-14 10 18", p.accent, 3.5) + rect(102, 196, 36, 9, 4.5, p.body2, `stroke="${p.detail}" stroke-opacity=".35"`)
      : line("M186 118C226 118 232 168 196 184S118 218 92 200", p.body, 6) + rect(78, 188, 26, 22, 5, p.body, `transform="rotate(30 91 199)"`) +
        rect(24, 78, 164, 80, 22, p.body) + rect(112, 78, 26, 80, 0, p.accent) + rect(24, 78, 164, 80, 22, p.sheen) + rect(170, 108, 22, 20, 5, p.body2) +
        [0, 1, 2].map((i) => circ(48 + i * 16, 118, 4.5, p.detail, `opacity="${i < 2 ? 1 : 0.3}"`)).join(""),
  charger: (p) =>
    rect(94, 40, 12, 30, 3, "#b8b39f") + rect(134, 40, 12, 30, 3, "#b8b39f") +
    rect(62, 68, 116, 124, 24, p.body) + rect(62, 68, 116, 124, 24, p.sheen) +
    rect(92, 108, 56, 15, 7.5, p.body2) + rect(98, 112, 44, 7, 3.5, "#0e0e0e") + rect(92, 134, 56, 15, 7.5, p.body2) + rect(98, 138, 44, 7, 3.5, "#0e0e0e") +
    rect(98, 164, 44, 6, 3, p.accent),
  watch: (p) =>
    rect(92, 14, 56, 76, 14, p.body2) + rect(92, 150, 56, 76, 14, p.body2) + [28, 38].map((y) => circ(120, y, 2.5, p.detail, `opacity=".4"`)).join("") +
    rect(168, 112, 8, 24, 4, p.accent) + rect(66, 78, 108, 108, 30, p.body) + rect(66, 78, 108, 108, 30, p.sheen) + rect(76, 88, 88, 88, 22, "#0c0c0c") +
    circ(120, 132, 30, "none", `stroke="#fff" stroke-opacity=".15" stroke-width="7"`) + `<circle cx="120" cy="132" r="30" fill="none" stroke="${p.accent}" stroke-width="7" stroke-linecap="round" stroke-dasharray="130 200" transform="rotate(-90 120 132)"/>` +
    rect(108, 124, 24, 4, 2, "#f5f2e9") + rect(112, 134, 16, 4, 2, "#f5f2e9", `opacity=".6"`),
};

/** Cropped detail views for kinds that have a single drawn view. [x, y, w, h] */
const crop: Partial<Record<ArtKind, [number, number, number, number]>> = {
  earbuds: [46, 40, 150, 150],
  speaker: [64, 80, 112, 112],
  microphone: [72, 10, 96, 120],
  mouse: [58, 14, 124, 124],
  lamp: [128, 20, 112, 112],
  controller: [118, 66, 100, 100],
  lens: [110, 60, 96, 130],
  charger: [74, 90, 100, 100],
  watch: [62, 70, 116, 120],
};

export function artSvgInner(kind: ArtKind, variant: ArtVariant, accent: string, tone: ArtTone, uid: string): string {
  const p = palette(tone, accent, uid);
  const defs = `<defs><linearGradient id="sheen-${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".24"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient><pattern id="mesh-${uid}" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.3" fill="#000" opacity=".55"/></pattern></defs>`;
  const ground = `<ellipse cx="120" cy="226" rx="76" ry="6" fill="#171717" opacity=".14"/>`;
  return defs + ground + draw[kind](p, variant);
}

export function artViewBox(kind: ArtKind, variant: ArtVariant): string {
  const c = variant === "b" ? crop[kind] : undefined;
  return c ? c.join(" ") : "0 0 240 240";
}

/** Standalone SVG document (for data URLs / textures). */
export function artSvgDocument(kind: ArtKind, variant: ArtVariant, accent: string, tone: ArtTone, size = 512): string {
  const uid = `${kind}${variant}${tone}${accent.replace(/[^a-z0-9]/gi, "")}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${artViewBox(kind, variant)}">${artSvgInner(kind, variant, accent, tone, uid)}</svg>`;
}

export const artDataUrl = (kind: ArtKind, variant: ArtVariant, accent: string, tone: ArtTone = "ink", size = 512) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(artSvgDocument(kind, variant, accent, tone, size))}`;
