"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { cancelMyOrder, type OrderActionResult } from "@/modules/orders/actions";

export function CancelOrderButton({ orderId, number }: { orderId: string; number: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [res, setRes] = useState<OrderActionResult | null>(null);
  return (
    <div>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger className="inline-flex min-h-11 items-center rounded-full border border-ink px-5 text-sm hover:bg-sand">Cancel this order</Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-[60] bg-ink/50" />
          <Dialog.Popup className="fixed top-1/2 left-1/2 z-[61] w-[min(28rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 rounded-(--radius-tile) bg-ivory p-6 shadow-2xl outline-none">
            <Dialog.Title className="font-display text-2xl font-bold">Cancel order {number}?</Dialog.Title>
            <Dialog.Description className="mt-2 text-mute">The items go back into stock. This cannot be undone.</Dialog.Description>
            <div className="mt-6 flex justify-end gap-2">
              <Dialog.Close className="inline-flex min-h-11 items-center rounded-full border border-ink px-5 text-sm hover:bg-sand">Keep order</Dialog.Close>
              <button type="button" disabled={pending} onClick={() => start(async () => { const r = await cancelMyOrder(orderId); setRes(r); setOpen(false); router.refresh(); })} className="inline-flex min-h-11 items-center rounded-full bg-coral-deep px-5 text-sm font-medium text-ivory hover:bg-[#8f3520]">{pending ? "Cancelling…" : "Cancel order"}</button>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
      <div aria-live="polite" className="mt-2">{res && (res.ok ? <p role="status" className="spec">{res.message}</p> : <p role="alert" className="text-sm font-medium text-coral-deep">{res.error}</p>)}</div>
    </div>
  );
}
