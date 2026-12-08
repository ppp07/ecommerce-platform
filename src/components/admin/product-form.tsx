"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import { useId, useState } from "react";

import { ProductVisual } from "@/components/store/product-visual";
import { collections } from "@/lib/collections";
import type { Product } from "@/modules/catalog/types";
import { productBg } from "@/lib/renders";

const field = "mt-1 block min-h-11 w-full rounded-lg border border-ink/40 bg-white px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

function Field({ label, children, hint }: { label: string; hint?: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children(id)}
      {hint && <p className="spec mt-1 text-mute">{hint}</p>}
    </div>
  );
}

/** Demo form: validates locally, never saves. A real version posts to an authorised server action. */
export function ProductForm({ product }: { product?: Product }) {
  const [images, setImages] = useState<string[]>(product ? ["Studio view (generated render)", "Detail view (generated render)"] : []);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const price = Number(d.get("price"));
    if (!String(d.get("name")).trim()) return setError("Enter a product name."), setMsg("");
    if (!Number.isFinite(price) || price <= 0) return setError("Enter a price greater than 0, in rupees."), setMsg("");
    setError("");
    setMsg("Demo only: nothing was saved. A real save would be authorised server-side, validated, and written to the audit log.");
  }

  return (
    <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-6 xl:grid-cols-[1.6fr_1fr]">
      <div className="space-y-5 rounded-xl border border-line bg-card p-5">
        <Field label="Name">{(id) => <input id={id} name="name" defaultValue={product?.name} autoComplete="off" className={field} />}</Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Category">{(id) => (
            <select id={id} name="collection" defaultValue={product?.collection ?? collections[0].slug} className={field}>
              {collections.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
          )}</Field>
          <Field label="Brand">{(id) => <input id={id} name="brand" defaultValue={product?.brand} autoComplete="off" className={field} />}</Field>
          <Field label="Price (₹)" hint="Stored as integer paise.">{(id) => <input id={id} name="price" type="number" inputMode="decimal" min="0" step="1" defaultValue={product ? product.pricePaise / 100 : ""} autoComplete="off" className={field} />}</Field>
          <Field label="Stock">{(id) => <input id={id} name="stock" type="number" inputMode="numeric" min="0" defaultValue={product?.stock ?? 0} autoComplete="off" className={field} />}</Field>
        </div>
        <Field label="Tagline">{(id) => <input id={id} name="tagline" defaultValue={product?.tagline} autoComplete="off" className={field} />}</Field>
        <Field label="Description">{(id) => <textarea id={id} name="description" rows={6} defaultValue={product?.description} className={field} />}</Field>
        <div aria-live="polite">
          {error && <p role="alert" className="text-sm font-medium text-coral-deep">{error}</p>}
          {msg && <p role="status" className="spec rounded bg-sand px-3 py-2">{msg}</p>}
        </div>
        <div className="flex gap-2">
          <button type="submit" className="inline-flex min-h-11 items-center rounded-full bg-ink px-6 text-sm font-medium text-ivory hover:bg-[#2c2c2c]">Save product (demo)</button>
        </div>
      </div>

      <section aria-labelledby="img-mgr" className="h-fit rounded-xl border border-line bg-card p-5">
        <h2 id="img-mgr" className="font-display text-xl font-bold">Images</h2>
        <p className="spec mt-1 text-mute">Demo UI. Uploads go to storage in a later milestone.</p>
        <ul className="mt-4 space-y-3">
          {images.map((src, i) => (
            <li key={`${src}-${i}`} className="flex items-center gap-3 rounded-lg border border-line p-2">
              <span className="relative size-14 shrink-0 rounded-md p-1.5" style={{ background: product ? productBg(product) : "#eee" }}>
                {product && <ProductVisual product={product} view={i % 2 === 0 ? 0 : 1} sizes="56px" />}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm">{i === 0 ? "Primary · " : ""}{src}</span>
              <button type="button" onClick={() => setImages(images.filter((_, j) => j !== i))} aria-label={`Remove image ${i + 1}`} className="inline-flex size-11 items-center justify-center rounded-full text-coral-deep hover:bg-coral/15">
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
          {images.length === 0 && <li className="text-sm text-mute">No images yet.</li>}
        </ul>
        <button type="button" onClick={() => setImages([...images, `New image ${images.length + 1} (placeholder)`])} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full border border-ink px-5 text-sm hover:bg-sand">
          <ImagePlus className="size-4" aria-hidden="true" /> Add image
        </button>
      </section>
    </form>
  );
}
