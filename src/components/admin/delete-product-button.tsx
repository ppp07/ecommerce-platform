"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Trash2 } from "lucide-react";
import { useState } from "react";

/** Confirmation before a destructive action. Demo: nothing is deleted. */
export function DeleteProductButton({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { setOpen(o); if (!o) setDone(false); }}>
      <Dialog.Trigger className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm text-coral-deep hover:bg-coral/15" aria-label={`Delete ${name}`}>
        <Trash2 className="size-4" aria-hidden="true" /> Delete
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[60] bg-ink/50 transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-[61] w-[min(28rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-ivory p-6 shadow-2xl outline-none">
          <Dialog.Title className="font-display text-2xl font-bold">Delete this product?</Dialog.Title>
          <Dialog.Description className="mt-2 text-mute">
            “{name}” would be removed from the storefront. Past orders keep their line-item snapshots. <b>Demo: nothing is actually deleted.</b>
          </Dialog.Description>
          {done && <p role="status" className="spec mt-4 rounded bg-sand px-3 py-2">Demo only: no data was changed. A real delete would be authorised server-side and written to the audit log.</p>}
          <div className="mt-6 flex justify-end gap-2">
            <Dialog.Close className="inline-flex min-h-11 items-center rounded-full border border-ink px-5 text-sm hover:bg-sand">{done ? "Close" : "Cancel"}</Dialog.Close>
            {!done && <button type="button" onClick={() => setDone(true)} className="inline-flex min-h-11 items-center rounded-full bg-coral-deep px-5 text-sm font-medium text-ivory hover:bg-[#8f3520]">Delete product</button>}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
