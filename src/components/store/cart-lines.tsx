"use client";

import Link from "next/link";
import { Trash2 } from "lucide-react";

import { Price } from "@/components/store/price";
import { ProductVisual } from "@/components/store/product-visual";
import { QtyStepper } from "@/components/store/qty-stepper";
import { useCart } from "@/modules/cart/store";
import { productBg } from "@/lib/renders";

/** Shared line list for the cart drawer and the cart page. */
export function CartLines({ onNavigate }: { onNavigate?: () => void }) {
  const { lines, setQty, remove } = useCart();
  return (
    <ul className="divide-y divide-line">
      {lines.map(({ product, qty, lineTotalPaise }) => (
        <li key={product.id} className="flex gap-4 py-5">
          <Link
            href={`/products/${product.slug}`}
            onClick={onNavigate}
            aria-hidden="true"
            tabIndex={-1}
            className="relative size-24 shrink-0 rounded-(--radius-tile) p-3"
            style={{ background: productBg(product) }}
          >
            <ProductVisual product={product} sizes="96px" />
          </Link>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="spec text-mute">{product.brand}</p>
            <Link href={`/products/${product.slug}`} onClick={onNavigate} className="font-display text-lg leading-tight font-semibold hover:underline">
              {product.name}
            </Link>
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
              <QtyStepper qty={qty} max={product.stock} name={product.name} onChange={(q) => setQty(product.id, q)} />
              <Price paise={lineTotalPaise} />
            </div>
          </div>
          <button
            type="button"
            onClick={() => remove(product.id)}
            aria-label={`Remove ${product.name} from cart`}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-mute hover:bg-sand hover:text-ink"
          >
            <Trash2 className="size-5" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}
