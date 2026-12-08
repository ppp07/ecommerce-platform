"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { setProductStatus, type ActionResult } from "@/modules/admin/actions";

type Status = "DRAFT" | "PUBLISHED" | "ARCHIVED";

const label: Record<Status, string> = { DRAFT: "Draft", PUBLISHED: "Published", ARCHIVED: "Archived" };
export const statusTone: Record<Status, string> = { DRAFT: "bg-butter text-ink", PUBLISHED: "bg-lime text-ink", ARCHIVED: "bg-ink text-ivory" };
export const StatusPill = ({ status }: { status: Status }) => <span className={`spec rounded-full px-2.5 py-1 ${statusTone[status]}`}>{label[status]}</span>;

const btn = "inline-flex min-h-11 items-center rounded-full border border-ink px-5 text-sm font-medium hover:bg-ink hover:text-ivory disabled:opacity-60";

/** Publish / unpublish / archive. Archiving asks for confirmation; nothing is ever hard-deleted. */
export function ProductStatus({ productId, name, status, canPublish, canArchive }: { productId: string; name: string; status: Status; canPublish: boolean; canArchive: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const [open, setOpen] = useState(false);

  const run = (to: Status) =>
    start(async () => {
      setResult(await setProductStatus(productId, to));
      setOpen(false);
      router.refresh();
    });

  return (
    <section aria-labelledby="status-h" className="rounded-xl border border-line bg-card p-5">
      <h2 id="status-h" className="font-display text-xl font-bold">Status</h2>
      <p className="mt-2"><StatusPill status={status} /></p>
      <div className="mt-4 flex flex-wrap gap-2">
        {canPublish && status !== "PUBLISHED" && <button type="button" disabled={pending} onClick={() => run("PUBLISHED")} className={btn}>{status === "ARCHIVED" ? "Restore and publish" : "Publish"}</button>}
        {canPublish && status === "PUBLISHED" && <button type="button" disabled={pending} onClick={() => run("DRAFT")} className={btn}>Unpublish</button>}
        {canArchive && status !== "ARCHIVED" && (
          <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger className="inline-flex min-h-11 items-center rounded-full px-5 text-sm text-coral-deep hover:bg-coral/15">Archive</Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Backdrop className="fixed inset-0 z-[60] bg-ink/50" />
              <Dialog.Popup className="fixed top-1/2 left-1/2 z-[61] w-[min(28rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-ivory p-6 shadow-2xl outline-none">
                <Dialog.Title className="font-display text-2xl font-bold">Archive this product?</Dialog.Title>
                <Dialog.Description className="mt-2 text-mute">“{name}” will disappear from the storefront and search. Past orders keep their line items, and you can restore it later.</Dialog.Description>
                <div className="mt-6 flex justify-end gap-2">
                  <Dialog.Close className="inline-flex min-h-11 items-center rounded-full border border-ink px-5 text-sm hover:bg-sand">Cancel</Dialog.Close>
                  <button type="button" disabled={pending} onClick={() => run("ARCHIVED")} className="inline-flex min-h-11 items-center rounded-full bg-coral-deep px-5 text-sm font-medium text-ivory hover:bg-[#8f3520]">Archive product</button>
                </div>
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        )}
      </div>
      <div aria-live="polite" className="mt-3">
        {result && (result.ok ? <p role="status" className="spec rounded bg-lime px-3 py-2">{result.message}</p> : <p role="alert" className="text-sm font-medium text-coral-deep">{result.error}</p>)}
      </div>
    </section>
  );
}
