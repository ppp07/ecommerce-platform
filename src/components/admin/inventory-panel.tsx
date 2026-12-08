"use client";

import { useActionState } from "react";

import { adjustInventory, setInventory } from "@/modules/admin/actions";
import { Field, FormMessage, fieldClass, primaryBtn } from "./product-form";

type Move = { id: string; delta: number; quantityAfter: number; reason: string; note: string | null; createdAt: string };

export function InventoryPanel({ productId, quantity, reserved, threshold, movements }: { productId: string; quantity: number; reserved: number; threshold: number; movements: Move[] }) {
  const [setState, setAction, setPending] = useActionState(setInventory, null);
  const [adjState, adjAction, adjPending] = useActionState(adjustInventory, null);
  const available = quantity - reserved;
  const err = (s: typeof setState) => (s && !s.ok ? s.fields?.quantity ?? s.fields?.delta : undefined);

  return (
    <section aria-labelledby="inv-h" className="rounded-xl border border-line bg-card p-5">
      <h2 id="inv-h" className="font-display text-xl font-bold">Inventory</h2>
      <dl className="mt-3 grid grid-cols-3 gap-3 text-center">
        {[["On hand", quantity], ["Reserved", reserved], ["Available", available]].map(([k, v]) => (
          <div key={String(k)} className="rounded-lg bg-sand/70 p-3"><dt className="spec text-mute">{k}</dt><dd className="font-display text-2xl font-bold tnum">{v}</dd></div>
        ))}
      </dl>
      <p className="spec mt-2 text-mute">Low-stock alert at {threshold} available.</p>

      {/* key remounts the form when the stored quantity changes, so `expected` is always what the admin last saw */}
      <form key={`set-${quantity}`} action={setAction} className="mt-5 space-y-3">
        <input type="hidden" name="productId" value={productId} />
        <input type="hidden" name="expected" value={quantity} />
        <Field label="Set stock to" error={err(setState)}>{(p) => <input {...p} name="quantity" type="number" inputMode="numeric" min={0} max={1000000} step={1} defaultValue={quantity} required autoComplete="off" className={fieldClass} />}</Field>
        <Field label="Note (optional)">{(p) => <input {...p} name="note" maxLength={200} autoComplete="off" className={fieldClass} />}</Field>
        <FormMessage state={setState} />
        <button type="submit" disabled={setPending} className={primaryBtn}>{setPending ? "Saving…" : "Set stock"}</button>
      </form>

      <form action={adjAction} className="mt-6 space-y-3 border-t border-line pt-5">
        <input type="hidden" name="productId" value={productId} />
        <Field label="Add or remove units" hint="Use a negative number to remove, e.g. -3. Safe if sales happen at the same time." error={err(adjState)}>{(p) => <input {...p} name="delta" type="number" inputMode="numeric" step={1} required autoComplete="off" className={fieldClass} />}</Field>
        <Field label="Reason (optional)">{(p) => <input {...p} name="note" maxLength={200} autoComplete="off" className={fieldClass} />}</Field>
        <FormMessage state={adjState} />
        <button type="submit" disabled={adjPending} className="inline-flex min-h-11 items-center rounded-full border border-ink px-6 text-sm font-medium hover:bg-ink hover:text-ivory disabled:opacity-60">{adjPending ? "Applying…" : "Apply change"}</button>
      </form>

      <h3 className="mt-6 font-display text-lg font-bold">Recent movements</h3>
      {movements.length === 0 ? <p className="mt-1 text-sm text-mute">No movements yet.</p> : (
        <ul className="mt-2 divide-y divide-line text-sm">
          {movements.map((m) => (
            <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
              <span><span className={`tnum font-medium ${m.delta < 0 ? "text-coral-deep" : ""}`}>{m.delta > 0 ? "+" : ""}{m.delta}</span> <span className="spec text-mute">{m.reason.replace("_", " ").toLowerCase()}{m.note ? `: ${m.note}` : ""}</span></span>
              <span className="spec text-mute tnum">→ {m.quantityAfter} · {m.createdAt}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
