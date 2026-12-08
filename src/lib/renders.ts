import type { Product } from "@/modules/catalog/types";

/**
 * Procedural 3D studio renders baked by `scripts/render/render-products.mjs` (GLSL SDF raymarcher,
 * original to this repo; no third-party assets). Files: public/renders/<kind>-a.png and -b.png
 * (two camera angles), transparent background with its own soft shadow and floor reflection.
 */
export const RENDERED_KINDS = ["headphones", "keyboard", "handheld", "camera", "powerbank", "speaker", "lens", "charger"] as const;
export const hasRender = (kind: string) => (RENDERED_KINDS as readonly string[]).includes(kind);
export const renderSrc = (kind: string, view: 0 | 1) => `/renders/${kind}-${view === 0 ? "a" : "b"}.png`;

/**
 * Per-product renders (one distinct model per catalogue item, baked by `scripts/render/bake-products.sh`):
 * public/products/<slug>-a.png and -b.png.
 */
export const PRODUCT_RENDER_SLUGS = new Set([
  "open-back-studio-headphones", "wireless-anc-headphones", "true-wireless-earbuds", "bookshelf-bluetooth-speaker",
  "usb-c-podcast-microphone", "75-hot-swap-mechanical-keyboard", "compact-65-aluminium-keyboard", "ergonomic-wireless-mouse",
  "articulating-desk-lamp", "led-monitor-light-bar", "pocket-handheld-console", "retro-style-handheld",
  "wireless-game-controller", "arcade-fight-pad", "gaming-headset", "instant-film-camera", "compact-mirrorless-camera",
  "50mm-prime-lens", "35mm-wide-lens", "pocket-action-camera", "20000-mah-power-bank", "10000-mah-slim-power-bank",
  "65w-gan-charger", "smart-fitness-band", "magnetic-wireless-charger",
]);
export const hasProductRender = (slug: string) => PRODUCT_RENDER_SLUGS.has(slug);
export const productRenderSrc = (slug: string, view: 0 | 1) => `/products/${slug}-${view === 0 ? "a" : "b"}.png`;

/** Dark studio backdrop the renders were lit for. */
export const STUDIO_BG = "radial-gradient(120% 90% at 50% 28%, #2b2b2b 0%, #171717 55%, #101010 100%)";

/** Background for a product's image frame: studio gradient for renders and dark photos, pastel tile for SVG art. */
export function productBg(p: Pick<Product, "art" | "images" | "slug">): string {
  if (p.images?.[0]?.src) return "#141414";
  return hasProductRender(p.slug) || hasRender(p.art.kind) ? STUDIO_BG : p.art.tile;
}
