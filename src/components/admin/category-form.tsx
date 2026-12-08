"use client";

import { useActionState } from "react";

import { saveCategory } from "@/modules/admin/actions";
import { Field, FormMessage, fieldClass, primaryBtn } from "./product-form";

export function CategoryForm({ category, locked }: { category?: { id: string; name: string; slug: string; blurb: string; sortOrder: number }; locked?: boolean }) {
  const [state, action, pending] = useActionState(saveCategory.bind(null, category?.id ?? null), null);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  return (
    <form action={action} className="space-y-4 rounded-xl border border-line bg-card p-5">
      <h2 className="font-display text-xl font-bold">{category ? `Edit ${category.name}` : "New category"}</h2>
      <fieldset disabled={pending} className="space-y-4">
        <Field label="Name" error={err("name")}>{(p) => <input {...p} name="name" defaultValue={category?.name} required maxLength={60} autoComplete="off" className={fieldClass} />}</Field>
        <Field label="Slug" hint={locked ? "Locked while the category has products." : "Used in the collection URL."} error={err("slug")}>{(p) => <input {...p} name="slug" defaultValue={category?.slug} required maxLength={40} readOnly={locked} autoComplete="off" spellCheck={false} className={fieldClass} />}</Field>
        <Field label="Description" error={err("blurb")}>{(p) => <textarea {...p} name="blurb" rows={3} defaultValue={category?.blurb} required maxLength={240} className={fieldClass} />}</Field>
        <Field label="Sort order" error={err("sortOrder")}>{(p) => <input {...p} name="sortOrder" type="number" inputMode="numeric" min={0} max={999} step={1} defaultValue={category?.sortOrder ?? 0} autoComplete="off" className={fieldClass} />}</Field>
      </fieldset>
      <FormMessage state={state} />
      <button type="submit" disabled={pending} className={primaryBtn}>{pending ? "Saving…" : "Save category"}</button>
    </form>
  );
}
