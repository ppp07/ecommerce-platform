"use client";

import { Trash2 } from "lucide-react";
import { useActionState, useId, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { deleteAddress, saveAddress, setDefaultAddress, updateProfile, type AccountResult } from "@/modules/accounts/actions";
import { INDIAN_STATES } from "@/modules/accounts/schemas";

const input = "mt-1 block min-h-12 w-full rounded-(--radius-card) border border-ink bg-card px-4 outline-offset-4 aria-[invalid=true]:border-coral-deep";

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (p: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => React.ReactNode }) {
  const id = useId();
  const mid = `${id}-m`;
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": error || hint ? mid : undefined })}
      {error ? <p id={mid} className="mt-1 text-sm font-medium text-coral-deep">{error}</p> : hint ? <p id={mid} className="spec mt-1 text-mute">{hint}</p> : null}
    </div>
  );
}

function Message({ state }: { state: AccountResult | null }) {
  return (
    <div aria-live="polite">
      {state && !state.ok && <p role="alert" className="text-sm font-medium text-coral-deep">{state.error}</p>}
      {state?.ok && <p role="status" className="spec rounded-(--radius-card) bg-lime px-3 py-2 text-ink">{state.message}</p>}
    </div>
  );
}
const errOf = (s: AccountResult | null, k: string) => (s && !s.ok ? s.fields?.[k] : undefined);

export function ProfileForm({ name, phone, email, marketingConsent }: { name: string; phone: string | null; email: string; marketingConsent: boolean }) {
  const [state, action, pending] = useActionState(updateProfile, null);
  return (
    <form action={action} className="space-y-4">
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        <legend className="sr-only">Profile</legend>
        <Field label="Full name" error={errOf(state, "name")}>{(p) => <input {...p} name="name" defaultValue={name} required maxLength={80} autoComplete="name" className={input} />}</Field>
        <Field label="Mobile number" hint="Optional. Used for delivery updates." error={errOf(state, "phone")}>{(p) => <input {...p} name="phone" type="tel" inputMode="tel" defaultValue={phone ?? ""} autoComplete="tel-national" spellCheck={false} className={input} />}</Field>
        <Field label="Email" hint="Your sign-in email cannot be changed here.">{(p) => <input {...p} value={email} readOnly className={`${input} bg-sand`} />}</Field>
        <label className="flex min-h-12 items-start gap-3 self-end text-sm sm:col-span-2">
          <input type="checkbox" name="marketingConsent" defaultChecked={marketingConsent} className="mt-1 size-5 shrink-0 accent-ink" />
          <span>Email me occasional news and offers from APORIA. You can change this any time.</span>
        </label>
      </fieldset>
      <Message state={state} />
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save profile"}</Button>
    </form>
  );
}

export type AddressValues = { id: string; label: string | null; fullName: string; phone: string; line1: string; line2: string | null; landmark: string | null; city: string; state: string; pincode: string; isDefault: boolean };

export function AddressForm({ address, onDone }: { address?: AddressValues; onDone?: () => void }) {
  const [state, action, pending] = useActionState(async (prev: AccountResult | null, fd: FormData) => {
    const res = await saveAddress(address?.id ?? null, prev, fd);
    if (res.ok) onDone?.();
    return res;
  }, null);
  return (
    <form action={action} className="space-y-4 rounded-(--radius-tile) bg-sand p-5">
      <h3 className="font-display text-xl font-bold">{address ? "Edit address" : "Add an address"}</h3>
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        <legend className="sr-only">Address</legend>
        <Field label="Full name" error={errOf(state, "fullName")}>{(p) => <input {...p} name="fullName" defaultValue={address?.fullName} required maxLength={80} autoComplete="shipping name" className={input} />}</Field>
        <Field label="Mobile number" error={errOf(state, "phone")}>{(p) => <input {...p} name="phone" type="tel" inputMode="tel" defaultValue={address?.phone} required autoComplete="shipping tel-national" spellCheck={false} className={input} />}</Field>
        <div className="sm:col-span-2"><Field label="Address line 1" hint="Flat, house number, building, street." error={errOf(state, "line1")}>{(p) => <input {...p} name="line1" defaultValue={address?.line1} required maxLength={120} autoComplete="shipping address-line1" className={input} />}</Field></div>
        <div className="sm:col-span-2"><Field label="Address line 2 (optional)" error={errOf(state, "line2")}>{(p) => <input {...p} name="line2" defaultValue={address?.line2 ?? ""} maxLength={120} autoComplete="shipping address-line2" className={input} />}</Field></div>
        <Field label="Landmark (optional)" error={errOf(state, "landmark")}>{(p) => <input {...p} name="landmark" defaultValue={address?.landmark ?? ""} maxLength={80} autoComplete="off" className={input} />}</Field>
        <Field label="City" error={errOf(state, "city")}>{(p) => <input {...p} name="city" defaultValue={address?.city} required maxLength={60} autoComplete="shipping address-level2" className={input} />}</Field>
        <Field label="State" error={errOf(state, "state")}>{(p) => (
          <select {...p} name="state" defaultValue={address?.state ?? ""} required autoComplete="shipping address-level1" className={input}>
            <option value="" disabled>Choose a state…</option>
            {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        )}</Field>
        <Field label="PIN code" error={errOf(state, "pincode")}>{(p) => <input {...p} name="pincode" inputMode="numeric" defaultValue={address?.pincode} required maxLength={6} autoComplete="shipping postal-code" spellCheck={false} className={input} />}</Field>
        <Field label="Label (optional)" hint="For example Home or Office." error={errOf(state, "label")}>{(p) => <input {...p} name="label" defaultValue={address?.label ?? ""} maxLength={30} autoComplete="off" className={input} />}</Field>
        <label className="flex min-h-12 items-center gap-3 text-sm sm:col-span-2"><input type="checkbox" name="isDefault" defaultChecked={address?.isDefault} className="size-5 accent-ink" /> Use as my default address</label>
      </fieldset>
      <Message state={state} />
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save address"}</Button>
    </form>
  );
}

export function AddressBook({ addresses }: { addresses: AddressValues[] }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<AccountResult | null>(null);
  const act = (fn: () => Promise<AccountResult>) => start(async () => setMsg(await fn()));

  return (
    <div className="space-y-5">
      {addresses.length === 0 && editing !== "new" && <p className="text-mute">No saved addresses yet. Add one to check out faster.</p>}
      <ul className="grid gap-4 md:grid-cols-2">
        {addresses.map((a) => (
          <li key={a.id} className="rounded-(--radius-tile) border border-line bg-card p-5">
            {editing === a.id ? (
              <AddressForm address={a} onDone={() => setEditing(null)} />
            ) : (
              <>
                <p className="flex items-center gap-2 font-medium">{a.fullName}{a.label && <span className="spec rounded-full bg-sand px-2 py-0.5">{a.label}</span>}{a.isDefault && <span className="spec rounded-full bg-lime px-2 py-0.5 text-ink">Default</span>}</p>
                <address className="mt-2 text-sm not-italic text-mute">
                  {a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.landmark ? `${a.landmark}, ` : ""}{a.city}, {a.state} {a.pincode}<br />Mobile {a.phone}
                </address>
                <div className="mt-4 flex flex-wrap gap-1">
                  <button type="button" onClick={() => setEditing(a.id)} className="inline-flex min-h-11 items-center rounded-full px-4 text-sm hover:bg-sand">Edit</button>
                  {!a.isDefault && <button type="button" disabled={pending} onClick={() => act(() => setDefaultAddress(a.id))} className="inline-flex min-h-11 items-center rounded-full px-4 text-sm hover:bg-sand">Make default</button>}
                  <button type="button" disabled={pending} onClick={() => act(() => deleteAddress(a.id))} aria-label={`Delete address for ${a.fullName}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm text-coral-deep hover:bg-coral/15"><Trash2 className="size-4" aria-hidden="true" /> Delete</button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      <Message state={msg} />
      {editing === "new" ? <AddressForm onDone={() => setEditing(null)} /> : <Button type="button" variant="outline" onClick={() => setEditing("new")}>Add an address</Button>}
    </div>
  );
}
