"use client";

import { useId, useState } from "react";

import type { FulfilmentStatus } from "@/modules/orders/types";

const options: FulfilmentStatus[] = ["pending", "processing", "shipped", "delivered", "cancelled", "returned"];

/** Demo: changes local state only. A real change is authorised server-side and audit-logged. */
export function StatusControl({ initial }: { initial: FulfilmentStatus }) {
  const id = useId();
  const [value, setValue] = useState(initial);
  const [msg, setMsg] = useState("");
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">Fulfilment status</label>
      <div className="mt-1 flex flex-wrap gap-2">
        <select id={id} value={value} onChange={(e) => { setValue(e.target.value as FulfilmentStatus); setMsg(""); }} className="min-h-11 rounded-lg border border-ink/40 bg-white px-3 capitalize">
          {options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        <button type="button" onClick={() => setMsg(`Demo only: status “${value}” was not saved.`)} className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-sm font-medium text-ivory hover:bg-[#2c2c2c]">Update status</button>
      </div>
      <p role="status" className="spec mt-2 min-h-5 text-mute">{msg}</p>
    </div>
  );
}
