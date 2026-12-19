"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { setAccountStatus, type ActionResult } from "@/modules/admin/actions";

const btn = "inline-flex min-h-11 items-center rounded-full border border-ink px-4 text-sm font-medium hover:bg-ink hover:text-ivory disabled:opacity-60";

/** Disable or re-enable one account. Disabling asks for confirmation and an optional short note. The server decides. */
export function AccountStatusControl({ userId, label, status, isSelf }: { userId: string; label: string; status: "ACTIVE" | "DISABLED"; isSelf: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");

  const run = (to: "ACTIVE" | "DISABLED") =>
    start(async () => {
      const r = await setAccountStatus(userId, to, to === "DISABLED" ? reason : undefined);
      setResult(r);
      if (r.ok) setOpen(false);
      setReason("");
      router.refresh();
    });

  return (
    <div>
      {status === "DISABLED" ? (
        <button type="button" disabled={pending} onClick={() => run("ACTIVE")} className={btn} aria-label={`Re-enable ${label}`}>Re-enable</button>
      ) : isSelf ? (
        <span className="spec text-mute">You</span>
      ) : (
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger className="inline-flex min-h-11 items-center rounded-full px-4 text-sm text-coral-deep hover:bg-coral/15" aria-label={`Disable ${label}`}>Disable</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Backdrop className="fixed inset-0 z-[60] bg-ink/50" />
            <Dialog.Popup className="fixed top-1/2 left-1/2 z-[61] w-[min(28rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-ivory p-6 shadow-2xl outline-none">
              <Dialog.Title className="font-display text-2xl font-bold">Disable this account?</Dialog.Title>
              <Dialog.Description className="mt-2 text-mute">{label} will be signed out everywhere straight away and will not be able to sign in until an administrator re-enables the account. Orders and data are kept.</Dialog.Description>
              <label className="mt-4 block text-sm font-medium" htmlFor={`reason-${userId}`}>Note for the audit log (optional)</label>
              <input id={`reason-${userId}`} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-line bg-card px-3" />
              <div className="mt-6 flex justify-end gap-2">
                <Dialog.Close className="inline-flex min-h-11 items-center rounded-full border border-ink px-5 text-sm hover:bg-sand">Cancel</Dialog.Close>
                <button type="button" disabled={pending} onClick={() => run("DISABLED")} className="inline-flex min-h-11 items-center rounded-full bg-coral-deep px-5 text-sm font-medium text-ivory disabled:opacity-60">Disable account</button>
              </div>
              <div aria-live="polite" className="mt-3">{result && !result.ok && <p role="alert" className="text-sm font-medium text-coral-deep">{result.error}</p>}</div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      )}
      <div aria-live="polite">{result?.ok && <p role="status" className="spec mt-1">{result.message}</p>}</div>
    </div>
  );
}
