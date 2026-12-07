"use client";

import Link from "next/link";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";

/**
 * DEMO FORMS. Nothing is validated server-side, sent, created or stored. Field values are never
 * read into state or logged. Real authentication arrives with the backend milestone.
 */
function Field({ label, name, type = "text", autoComplete, hint, minLength }: { label: string; name: string; type?: string; autoComplete?: string; hint?: string; minLength?: number }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-medium">{label}</label>
      <input id={id} name={name} type={type} autoComplete={autoComplete} required minLength={minLength} aria-describedby={hint ? `${id}-hint` : undefined} className="min-h-12 w-full rounded-(--radius-card) border border-ink bg-card px-4 outline-offset-4" />
      {hint && <p id={`${id}-hint`} className="spec mt-1 text-mute">{hint}</p>}
    </div>
  );
}

type Kind = "login" | "register" | "forgot";

const COPY: Record<Kind, { cta: string; done: string }> = {
  login: { cta: "Sign in", done: "Demo only: sign-in is not implemented yet. You are not signed in, and nothing was sent." },
  register: { cta: "Create account", done: "Demo only: no account was created and nothing was stored. Registration arrives with the authentication milestone." },
  forgot: { cta: "Send reset link", done: "Demo only: no email was sent. Password reset arrives with the authentication milestone." },
};

export function AuthForm({ kind }: { kind: Kind }) {
  const [done, setDone] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setDone(true);
      }}
      className="space-y-5"
      noValidate={false}
    >
      {kind === "register" && <Field label="Full name" name="name" autoComplete="name" />}
      <Field label="Email" name="email" type="email" autoComplete="email" />
      {kind !== "forgot" && (
        <Field label="Password" name="password" type="password" autoComplete={kind === "login" ? "current-password" : "new-password"} minLength={kind === "register" ? 8 : undefined} hint={kind === "register" ? "At least 8 characters." : undefined} />
      )}
      {kind === "login" && (
        <p className="text-sm"><Link href="/forgot-password" className="underline underline-offset-4">Forgot your password?</Link></p>
      )}
      <Button type="submit" size="lg" className="w-full">{COPY[kind].cta}</Button>
      <p role="status" aria-live="polite" className={done ? "spec rounded-(--radius-card) bg-sand px-3 py-2" : "sr-only"}>{done ? COPY[kind].done : ""}</p>
    </form>
  );
}
