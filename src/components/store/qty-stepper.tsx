"use client";

import { Minus, Plus } from "lucide-react";

import { MAX_QTY_PER_LINE } from "@/modules/cart/types";

export function QtyStepper({ qty, max = MAX_QTY_PER_LINE, name, onChange }: { qty: number; max?: number; name: string; onChange: (q: number) => void }) {
  const btn = "inline-flex size-11 items-center justify-center rounded-full hover:bg-sand disabled:opacity-40 disabled:hover:bg-transparent";
  return (
    <div role="group" aria-label={`Quantity of ${name}`} className="inline-flex items-center rounded-full border border-line">
      <button type="button" className={btn} aria-label={`Decrease quantity of ${name}`} onClick={() => onChange(qty - 1)}>
        <Minus className="size-4" aria-hidden="true" />
      </button>
      <span className="spec tnum w-6 text-center text-sm" aria-live="polite">{qty}</span>
      <button type="button" className={btn} aria-label={`Increase quantity of ${name}`} disabled={qty >= Math.min(max, MAX_QTY_PER_LINE)} onClick={() => onChange(qty + 1)}>
        <Plus className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
