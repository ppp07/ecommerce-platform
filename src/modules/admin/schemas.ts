import { z } from "zod";

/**
 * Server-side validation for every admin write. Money is parsed from a rupee string into integer paise
 * (never via floating point multiplication), and bounds mirror the database CHECK constraints.
 */
const MAX_PAISE = 10_000_000_00; // ₹1 crore ceiling: catches typos like an extra zero or two

export function rupeesToPaise(input: string): number | null {
  const m = input.trim().replace(/,/g, "").match(/^(\d{1,8})(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  const paise = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || 0);
  return paise;
}

const rupees = (label: string) =>
  z.string().trim().transform((v, ctx) => {
    const p = rupeesToPaise(v);
    if (p === null) { ctx.addIssue({ code: "custom", message: `${label}: enter a rupee amount like 4999 or 4999.50.` }); return z.NEVER; }
    if (p <= 0) { ctx.addIssue({ code: "custom", message: `${label} must be greater than ₹0.` }); return z.NEVER; }
    if (p > MAX_PAISE) { ctx.addIssue({ code: "custom", message: `${label} is above the ₹1,00,00,000 limit.` }); return z.NEVER; }
    return p;
  });

export const IMAGE_PATH = /^\/(products|renders)\/[a-z0-9][a-z0-9._/-]*\.(png|jpe?g|webp|avif)$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const text = (label: string, min: number, max: number) =>
  z.string().trim().min(min, `${label} is required.`).max(max, `${label} must be at most ${max} characters.`);

const lines = (s: string) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

export const productSchema = z.object({
  name: text("Name", 2, 120),
  slug: z.string().trim().toLowerCase().max(80).regex(SLUG, "Slug: lowercase letters, numbers and single hyphens only."),
  sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{2,31}$/, "SKU: 3–32 letters, numbers or hyphens."),
  brand: text("Brand", 1, 60),
  categoryId: z.string().trim().min(1, "Choose a category."),
  tagline: text("Tagline", 1, 160),
  description: text("Description", 10, 4000),
  highlights: z.string().transform(lines).pipe(z.array(text("Highlight", 1, 80)).min(1, "Add 1–3 highlights, one per line.").max(3, "Add 1–3 highlights, one per line.")),
  price: rupees("Price"),
  compareAt: z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null;
    const p = rupeesToPaise(v);
    if (p === null || p <= 0 || p > MAX_PAISE) { ctx.addIssue({ code: "custom", message: "Compare-at price: enter a valid rupee amount or leave blank." }); return z.NEVER; }
    return p;
  }),
  isNew: z.boolean(),
  bestseller: z.boolean(),
  specs: z.string().transform(lines).pipe(
    z.array(z.string().max(200).regex(/^[^:]{1,60}:\s*\S.{0,138}$/, "Specs: one per line as “Label: value”.")).max(12, "At most 12 specs."),
  ),
  images: z.string().transform(lines).pipe(
    z.array(z.string().max(300)).max(8, "At most 8 images."),
  ),
}).superRefine((v, ctx) => {
  if (v.compareAt !== null && v.compareAt <= v.price) ctx.addIssue({ code: "custom", path: ["compareAt"], message: "Compare-at price must be higher than the price." });
});

export type ProductInput = z.output<typeof productSchema>;

/** "path | alt text" per line; path must be a file we serve from /public. */
export function parseImages(raw: string[]): { src: string; alt: string }[] | { error: string } {
  const out: { src: string; alt: string }[] = [];
  for (const line of raw) {
    const [src, ...rest] = line.split("|");
    const path = src.trim();
    const alt = rest.join("|").trim();
    if (!IMAGE_PATH.test(path) || path.includes("..")) return { error: `Image path “${path.slice(0, 60)}” must look like /products/name.png (png, jpg, webp or avif).` };
    if (alt.length < 3 || alt.length > 200) return { error: `Image “${path}” needs alt text of 3–200 characters after a “|”.` };
    out.push({ src: path, alt });
  }
  return out;
}

export function parseSpecs(raw: string[]): { label: string; value: string }[] {
  return raw.map((l) => { const i = l.indexOf(":"); return { label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() }; });
}

export const categorySchema = z.object({
  name: text("Name", 2, 60),
  slug: z.string().trim().toLowerCase().max(40).regex(SLUG, "Slug: lowercase letters, numbers and single hyphens only."),
  blurb: text("Description", 10, 240),
  sortOrder: z.coerce.number().int("Sort order must be a whole number.").min(0).max(999),
});

export const inventorySetSchema = z.object({
  productId: z.string().min(1),
  expected: z.coerce.number().int().min(0),
  quantity: z.coerce.number({ error: "Enter a whole number of units." }).int("Enter a whole number of units.").min(0, "Stock cannot be negative.").max(1_000_000, "That quantity looks wrong (max 1,000,000)."),
  note: z.string().trim().max(200).optional(),
});

export const inventoryAdjustSchema = z.object({
  productId: z.string().min(1),
  delta: z.coerce.number({ error: "Enter a whole number." }).int("Enter a whole number.").refine((n) => n !== 0, "Change cannot be zero.").refine((n) => Math.abs(n) <= 100_000, "Change is too large."),
  note: z.string().trim().max(200).optional(),
});

export const thresholdSchema = z.object({ productId: z.string().min(1), lowStockThreshold: z.coerce.number().int().min(0).max(10_000) });
