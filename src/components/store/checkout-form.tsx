"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Price } from "@/components/store/price";
import { placeOrderAction, type OrderActionResult } from "@/modules/orders/actions";

export type CheckoutAddress = { id: string; fullName: string; phone: string; line1: string; line2: string | null; landmark: string | null; city: string; state: string; pincode: string; isDefault: boolean; label: string | null };

/** The one place an order is submitted. Everything shown here is re-verified by the server when the form is posted. */
export function CheckoutForm({ addresses, expectedTotalPaise, blocked }: { addresses: CheckoutAddress[]; expectedTotalPaise: number; blocked: string | null }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<OrderActionResult | null, FormData>(placeOrderAction, null);
  // One key per checkout attempt: a double click or a retry after a network drop returns the same order, never a second one.
  const [key] = useState(() => crypto.randomUUID());
  const initial = addresses.find((a) => a.isDefault)?.id ?? addresses[0]?.id ?? "";
  const [addressId, setAddressId] = useState(initial);

  useEffect(() => {
    // The totals or stock changed under the shopper: reload the page's figures.
    if (state && !state.ok && (state.code === "PRICE_CHANGED" || state.code === "OUT_OF_STOCK" || state.code === "UNAVAILABLE")) router.refresh();
  }, [state, router]);

  return (
    <form action={action} className="space-y-8">
      <input type="hidden" name="idempotencyKey" value={key} />
      <input type="hidden" name="expectedTotalPaise" value={expectedTotalPaise} />

      <fieldset className="space-y-3">
        <legend className="font-display text-2xl font-bold">Delivery address</legend>
        {addresses.length === 0 ? (
          <p className="rounded-(--radius-card) border border-ink bg-card p-4">You have no saved address yet. <Link href="/account/addresses" className="underline underline-offset-4">Add a delivery address</Link>, then come back to check out.</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {addresses.map((a) => (
              <li key={a.id}>
                <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-(--radius-tile) border border-line bg-card p-4 has-[:checked]:border-ink has-[:checked]:bg-sand">
                  <input type="radio" name="addressId" value={a.id} checked={addressId === a.id} onChange={() => setAddressId(a.id)} className="mt-1 size-5 accent-ink" />
                  <span className="text-sm">
                    <span className="block font-medium">{a.fullName}{a.label ? ` · ${a.label}` : ""}</span>
                    {a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}, {a.state} {a.pincode}<br />Mobile {a.phone}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <Link href="/account/addresses" className="spec inline-flex min-h-11 items-center underline underline-offset-4">Manage addresses</Link>
      </fieldset>

      <section aria-labelledby="pay-h" className="rounded-(--radius-tile) border-2 border-dashed border-ink bg-lime/60 p-5">
        <h2 id="pay-h" className="font-display text-2xl font-bold">Test payment</h2>
        <p className="mt-2">This is a demonstration store. <b>No payment is taken</b> and no card details are asked for. Placing this order creates a test order that you can view, and stock is reserved for it.</p>
      </section>

      <div aria-live="polite" className="space-y-2">
        {blocked && <p role="alert" className="font-medium text-coral-deep">{blocked}</p>}
        {state && !state.ok && <p role="alert" className="font-medium text-coral-deep">{state.error}{state.totalPaise !== undefined && <> New total: <Price paise={state.totalPaise} />.</>}</p>}
      </div>
      <Button type="submit" size="lg" disabled={pending || addresses.length === 0 || Boolean(blocked)}>{pending ? "Placing test order…" : <>Place test order · <Price paise={expectedTotalPaise} /></>}</Button>
    </form>
  );
}
