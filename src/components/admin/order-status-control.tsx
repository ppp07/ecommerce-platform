"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { updateOrderStatus, type OrderActionResult } from "@/modules/orders/actions";
import { TRANSITIONS, type OrderStatusName } from "@/modules/orders/transitions";

const LABEL: Record<OrderStatusName, string> = { PENDING: "Pending", PROCESSING: "Start processing", SHIPPED: "Mark shipped", DELIVERED: "Mark delivered", CANCELLED: "Cancel order" };

/** Only the transitions the state machine allows are offered; the server re-checks them and refuses anything else. */
export function OrderStatusControl({ orderId, number, status, canUpdate }: { orderId: string; number: string; status: OrderStatusName; canUpdate: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [res, setRes] = useState<OrderActionResult | null>(null);
  const [open, setOpen] = useState(false);
  const next = TRANSITIONS[status];
  const run = (to: OrderStatusName) => start(async () => { setRes(await updateOrderStatus(orderId, to)); setOpen(false); router.refresh(); });

  return (
    <section aria-labelledby="st-h">
      <h2 id="st-h" className="font-display text-lg font-bold">Update status</h2>
      {!canUpdate ? <p className="mt-2 text-sm text-mute">Your role can view orders but not change them.</p> : next.length === 0 ? <p className="mt-2 text-sm text-mute">This order is {status.toLowerCase()}. No further changes are possible.</p> : (
        <div className="mt-3 flex flex-wrap gap-2">
          {next.filter((s) => s !== "CANCELLED").map((s) => (
            <button key={s} type="button" disabled={pending} onClick={() => run(s)} className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-sm font-medium text-ivory hover:bg-[#2c2c2c] disabled:opacity-60">{LABEL[s]}</button>
          ))}
          {next.includes("CANCELLED") && (
            <Dialog.Root open={open} onOpenChange={setOpen}>
              <Dialog.Trigger className="inline-flex min-h-11 items-center rounded-full px-5 text-sm text-coral-deep hover:bg-coral/15">Cancel order</Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Backdrop className="fixed inset-0 z-[60] bg-ink/50" />
                <Dialog.Popup className="fixed top-1/2 left-1/2 z-[61] w-[min(28rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-ivory p-6 shadow-2xl outline-none">
                  <Dialog.Title className="font-display text-2xl font-bold">Cancel order {number}?</Dialog.Title>
                  <Dialog.Description className="mt-2 text-mute">The items are returned to stock and the customer sees the order as cancelled. This cannot be undone.</Dialog.Description>
                  <div className="mt-6 flex justify-end gap-2">
                    <Dialog.Close className="inline-flex min-h-11 items-center rounded-full border border-ink px-5 text-sm hover:bg-sand">Keep order</Dialog.Close>
                    <button type="button" disabled={pending} onClick={() => run("CANCELLED")} className="inline-flex min-h-11 items-center rounded-full bg-coral-deep px-5 text-sm font-medium text-ivory hover:bg-[#8f3520]">Cancel order</button>
                  </div>
                </Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          )}
        </div>
      )}
      <div aria-live="polite" className="mt-3">{res && (res.ok ? <p role="status" className="spec rounded bg-lime px-3 py-2">{res.message}</p> : <p role="alert" className="text-sm font-medium text-coral-deep">{res.error}</p>)}</div>
    </section>
  );
}
