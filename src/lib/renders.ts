import type { Product } from "@/modules/catalog/types";

/**
 * Procedural 3D studio renders baked by `scripts/render/render-products.mjs` (GLSL SDF raymarcher,
 * original to this repo; no third-party assets). Files: public/renders/<kind>-a.png and -b.png
 * (two camera angles), transparent background with its own soft shadow and floor reflection.
 */
export const RENDERED_KINDS = ["headphones", "keyboard", "handheld", "camera", "powerbank", "speaker", "lens", "charger"] as const;
export const hasRender = (kind: string) => (RENDERED_KINDS as readonly string[]).includes(kind);
export const renderSrc = (kind: string, view: 0 | 1) => `/renders/${kind}-${view === 0 ? "a" : "b"}.png`;

/** Dark studio backdrop the renders were lit for. */
export const STUDIO_BG = "radial-gradient(120% 90% at 50% 28%, #2b2b2b 0%, #171717 55%, #101010 100%)";

/** Background for a product's image frame: studio gradient for renders and dark photos, pastel tile for SVG art. */
export function productBg(p: Pick<Product, "art" | "images">): string {
  const first = p.images?.[0];
  if (first?.src) return first.kind === "render" ? STUDIO_BG : "#141414";
  return hasRender(p.art.kind) ? STUDIO_BG : p.art.tile;
}
