"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId } from "react";

import type { ActionResult } from "@/modules/admin/actions";

export const fieldClass = "mt-1 block min-h-11 w-full rounded-lg border border-ink/40 bg-white px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-[invalid=true]:border-coral-deep";

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: (p: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => React.ReactNode }) {
  const id = useId();
  const msgId = `${id}-msg`;
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": error || hint ? msgId : undefined })}
      {error ? <p id={msgId} className="mt-1 text-sm font-medium text-coral-deep">{error}</p> : hint ? <p id={msgId} className="spec mt-1 text-mute">{hint}</p> : null}
    </div>
  );
}

export function FormMessage({ state }: { state: ActionResult | null }) {
  return (
    <div aria-live="polite">
      {state && !state.ok && <p role="alert" className="text-sm font-medium text-coral-deep">{state.error}</p>}
      {state?.ok && <p role="status" className="spec rounded bg-lime px-3 py-2 text-ink">{state.message}</p>}
    </div>
  );
}

export const primaryBtn = "inline-flex min-h-11 items-center rounded-full bg-ink px-6 text-sm font-medium text-ivory hover:bg-[#2c2c2c] disabled:opacity-60";

export type ProductFormValues = {
  name: string; slug: string; sku: string; brand: string; categoryId: string; tagline: string; description: string;
  highlights: string; price: string; compareAt: string; isNew: boolean; bestseller: boolean; specs: string; images: string;
  quantity?: number; lowStockThreshold?: number;
};

type Action = (prev: ActionResult | null, fd: FormData) => Promise<ActionResult>;

export function ProductForm({ action, categories, values, create, readOnly }: { action: Action; categories: { id: string; name: string }[]; values?: ProductFormValues; create?: boolean; readOnly?: boolean }) {
  const [state, formAction, pending] = useActionState(action, null);
  const router = useRouter();
  useEffect(() => {
    if (create && state?.ok && state.id) router.push(`/admin/products/${state.id}/edit`);
  }, [create, state, router]);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  const previews = (values?.images ?? "").split("\n").map((l) => l.split("|")[0].trim()).filter(Boolean);

  return (
    <form action={formAction} className="grid grid-cols-1 gap-6 xl:grid-cols-[1.6fr_1fr]">
      <fieldset disabled={readOnly || pending} className="min-w-0 space-y-5 rounded-xl border border-line bg-card p-5">
        <legend className="sr-only">Product details</legend>
        <Field label="Name" error={err("name")}>{(p) => <input {...p} name="name" defaultValue={values?.name} required maxLength={120} autoComplete="off" className={fieldClass} />}</Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Slug" hint="Used in the product URL." error={err("slug")}>{(p) => <input {...p} name="slug" defaultValue={values?.slug} required maxLength={80} autoComplete="off" spellCheck={false} className={fieldClass} />}</Field>
          <Field label="SKU" error={err("sku")}>{(p) => <input {...p} name="sku" defaultValue={values?.sku} required maxLength={32} autoComplete="off" spellCheck={false} className={fieldClass} />}</Field>
          <Field label="Category" error={err("categoryId")}>{(p) => (
            <select {...p} name="categoryId" defaultValue={values?.categoryId ?? categories[0]?.id} className={fieldClass}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}</Field>
          <Field label="Brand" error={err("brand")}>{(p) => <input {...p} name="brand" defaultValue={values?.brand} required maxLength={60} autoComplete="off" className={fieldClass} />}</Field>
          <Field label="Price (₹)" hint="Whole rupees or with paise, e.g. 4999.50. Stored as integer paise." error={err("price")}>{(p) => <input {...p} name="price" inputMode="decimal" defaultValue={values?.price} required autoComplete="off" className={fieldClass} />}</Field>
          <Field label="Compare-at price (₹)" hint="Optional. Must be higher than the price." error={err("compareAt")}>{(p) => <input {...p} name="compareAt" inputMode="decimal" defaultValue={values?.compareAt} autoComplete="off" className={fieldClass} />}</Field>
          {create && (
            <>
              <Field label="Opening stock" error={err("quantity")}>{(p) => <input {...p} name="quantity" type="number" inputMode="numeric" min={0} max={1000000} step={1} defaultValue={0} autoComplete="off" className={fieldClass} />}</Field>
              <Field label="Low-stock threshold" error={err("lowStockThreshold")}>{(p) => <input {...p} name="lowStockThreshold" type="number" inputMode="numeric" min={0} step={1} defaultValue={5} autoComplete="off" className={fieldClass} />}</Field>
            </>
          )}
        </div>
        <Field label="Tagline" error={err("tagline")}>{(p) => <input {...p} name="tagline" defaultValue={values?.tagline} required maxLength={160} autoComplete="off" className={fieldClass} />}</Field>
        <Field label="Description" error={err("description")}>{(p) => <textarea {...p} name="description" rows={6} defaultValue={values?.description} required maxLength={4000} className={fieldClass} />}</Field>
        <Field label="Highlights" hint="One per line, 1 to 3. Shown on product cards." error={err("highlights")}>{(p) => <textarea {...p} name="highlights" rows={3} defaultValue={values?.highlights} required className={fieldClass} />}</Field>
        <Field label="Specifications" hint="One per line as “Label: value”. Up to 12." error={err("specs")}>{(p) => <textarea {...p} name="specs" rows={6} defaultValue={values?.specs} className={fieldClass} />}</Field>
        <div className="flex flex-wrap gap-6">
          <label className="inline-flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="isNew" defaultChecked={values?.isNew} className="size-5 accent-ink" /> Show “New” badge</label>
          <label className="inline-flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="bestseller" defaultChecked={values?.bestseller} className="size-5 accent-ink" /> Bestseller</label>
        </div>
        <FormMessage state={state} />
        {!readOnly && <button type="submit" className={primaryBtn}>{pending ? "Saving…" : create ? "Create draft" : "Save product"}</button>}
      </fieldset>

      <section aria-labelledby="img-mgr" className="h-fit rounded-xl border border-line bg-card p-5">
        <h2 id="img-mgr" className="font-display text-xl font-bold">Images</h2>
        <p className="spec mt-1 text-mute">Files from <code>/public/products</code> or <code>/public/renders</code>. The first image is the primary one. Direct uploads need object storage and are not enabled yet.</p>
        <fieldset disabled={readOnly || pending} className="mt-4">
          <Field label="Image paths and alt text" hint="One per line: /products/name-a.png | Describe the picture. Up to 8." error={err("images")}>{(p) => <textarea {...p} name="images" rows={6} defaultValue={values?.images} spellCheck={false} className={`${fieldClass} font-mono text-sm`} />}</Field>
        </fieldset>
        {previews.length > 0 && (
          <ul className="mt-4 grid grid-cols-4 gap-2">
            {previews.slice(0, 8).map((src, i) => (
              <li key={`${src}-${i}`} className="relative aspect-square overflow-hidden rounded-md bg-sand">
                <Image src={src} alt="" fill sizes="80px" className="object-contain p-1" />
              </li>
            ))}
          </ul>
        )}
      </section>
    </form>
  );
}
