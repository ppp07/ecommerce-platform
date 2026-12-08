import { z } from "zod";

import type { Product } from "./types";

/** Runtime validation for catalogue records (seed data, and anything written through a future admin). */
const paise = z.number().int("money is integer paise").positive().max(100_000_000);

export const productSchema = z
  .object({
    id: z.string().regex(/^prod_\d{3}$/),
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    sku: z.string().regex(/^APO-[A-Z]{3}-\d{3}$/),
    name: z.string().min(3).max(80),
    brand: z.string().min(1).max(40),
    collection: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    tagline: z.string().min(1).max(160),
    description: z.string().min(20).max(1200),
    highlights: z.array(z.string().min(1).max(40)).min(1).max(3),
    specs: z.array(z.object({ label: z.string().min(1), value: z.string().min(1) })).min(1),
    pricePaise: paise,
    compareAtPaise: paise.optional(),
    stock: z.number().int().min(0).max(100_000),
    isNew: z.boolean().optional(),
    bestseller: z.boolean().optional(),
    isDemo: z.boolean(),
    createdAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    art: z.object({ kind: z.string().min(1), accent: z.string().min(1), tone: z.string().min(1), tile: z.string().min(1) }),
    images: z
      .array(
        z.object({
          kind: z.enum(["render", "photo"]),
          src: z.string().startsWith("/"),
          alt: z.string().min(1),
          credit: z.string().optional(),
        }),
      )
      .optional(),
  })
  .superRefine((p, ctx) => {
    if (p.compareAtPaise !== undefined && p.compareAtPaise <= p.pricePaise) {
      ctx.addIssue({ code: "custom", path: ["compareAtPaise"], message: "compare-at price must exceed the price" });
    }
    if (p.images?.some((i) => i.kind === "photo" && !i.credit && !i.src.startsWith("/products/"))) {
      ctx.addIssue({ code: "custom", path: ["images"], message: "third-party photos need a credit" });
    }
  });

export class CatalogueValidationError extends Error {}

/** Validates every product and the cross-record rules (unique id, slug and SKU). Returns the same list. */
export function validateCatalogue(list: Product[], knownCollections: string[]): Product[] {
  const seen = { id: new Set<string>(), slug: new Set<string>(), sku: new Set<string>() };
  for (const p of list) {
    const r = productSchema.safeParse(p);
    if (!r.success) throw new CatalogueValidationError(`${p.id ?? "?"}: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
    for (const k of ["id", "slug", "sku"] as const) {
      if (seen[k].has(p[k])) throw new CatalogueValidationError(`duplicate ${k}: ${p[k]}`);
      seen[k].add(p[k]);
    }
    if (!knownCollections.includes(p.collection)) throw new CatalogueValidationError(`${p.id}: unknown collection "${p.collection}"`);
  }
  return list;
}
