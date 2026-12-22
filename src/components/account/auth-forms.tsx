"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";
import { PASSWORD_MAX, PASSWORD_MIN, validatePassword } from "@/lib/auth/password-policy";
import { safeNext } from "@/lib/auth/safe-next";
import { confirmEmail } from "@/modules/accounts/verification";

const INPUT = "min-h-12 w-full rounded-(--radius-card) border border-ink bg-card px-4 outline-offset-4";

function Field({ label, name, type = "text", autoComplete, hint, defaultValue }: { label: string; name: string; type?: string; autoComplete?: string; hint?: string; defaultValue?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-medium">{label}</label>
      <input id={id} name={name} type={type} autoComplete={autoComplete} defaultValue={defaultValue} required maxLength={type === "password" ? PASSWORD_MAX : 254} aria-describedby={hint ? `${id}-hint` : undefined} className={INPUT} spellCheck={false} />
      {hint && <p id={`${id}-hint`} className="spec mt-1 text-mute">{hint}</p>}
    </div>
  );
}

function Check({ name, children, required }: { name: string; children: React.ReactNode; required?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input id={id} name={name} type="checkbox" required={required} className="mt-1 size-5 shrink-0 accent-ink" />
      <label htmlFor={id} className="text-sm leading-snug">{children}</label>
    </div>
  );
}

function Status({ error, info }: { error?: string; info?: string }) {
  return (
    <div aria-live="polite">
      {error && <p role="alert" className="rounded-(--radius-card) border border-coral-deep bg-card px-4 py-3 text-sm text-coral-deep">{error}</p>}
      {info && <p role="status" className="spec rounded-(--radius-card) bg-sand px-4 py-3">{info}</p>}
    </div>
  );
}

const field = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const rateLimited = (e: { status?: number } | null) => e?.status === 429;
/** Only returned after the password verified, so it tells nobody anything they did not already hold credentials for. */
const disabledAccount = (e: { status?: number; code?: string } | null) => e?.status === 403 && e.code === "ACCOUNT_DISABLED";
const DISABLED_MESSAGE = "This account has been disabled. Contact APORIA support to restore access.";

export function LoginForm({ next }: { next?: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setBusy(true);
        setError("");
        const { error: err } = await authClient.signIn.email({ email: field(fd, "email"), password: String(fd.get("password") ?? "") });
        if (err) {
          setError(rateLimited(err) ? "Too many attempts. Wait a minute and try again." : disabledAccount(err) ? DISABLED_MESSAGE : "Email or password is incorrect.");
          setBusy(false);
          return;
        }
        // A full navigation, not router.replace(): the signed-out header prefetches /account, and the client router cache keeps that
        // answer (a redirect to /login). Reusing it after sign-in left the visitor on /login in a refresh loop (found on the Day 42
        // preview, regression test in tests/journeys/auth.spec.ts). A real page load always starts from the new session. safeNext
        // still restricts the target to a same-origin path.
        window.location.assign(safeNext(next));
      }}
    >
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Field label="Password" name="password" type="password" autoComplete="current-password" />
      <p className="text-sm"><Link href="/forgot-password" className="underline underline-offset-4">Forgot your password?</Link></p>
      <Status error={error} />
      <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
    </form>
  );
}

export function RegisterForm({ next }: { next?: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const email = field(fd, "email");
        const password = String(fd.get("password") ?? "");
        const problem = validatePassword(password, email);
        if (problem) return setError(problem);
        setBusy(true);
        setError("");
        const { error: err } = await authClient.signUp.email({
          name: field(fd, "name"),
          email,
          password,
          marketingConsent: fd.get("marketing") === "on",
          acceptPrivacy: fd.get("privacy") === "on",
          callbackURL: safeNext(next, "/account"),
        } as Parameters<typeof authClient.signUp.email>[0]);
        if (err) {
          // Never reveal whether an email is already registered.
          setError(rateLimited(err) ? "Too many attempts. Wait a minute and try again." : err.status === 400 || err.status === 422 ? err.message || "Check your details and try again." : "We could not create the account. Check your details and try again.");
          setBusy(false);
          return;
        }
        router.replace(`/verify-email?sent=1&next=${encodeURIComponent(safeNext(next, "/account"))}`);
        router.refresh();
      }}
    >
      <Field label="Full name" name="name" autoComplete="name" />
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Field label="Password" name="password" type="password" autoComplete="new-password" hint={`At least ${PASSWORD_MIN} characters. A short phrase works well. No special characters required.`} />
      <fieldset className="space-y-3 rounded-(--radius-card) bg-sand p-4">
        <legend className="sr-only">Privacy and marketing</legend>
        <Check name="privacy" required>
          I have read the <Link href="/privacy" className="underline underline-offset-4">privacy notice</Link> and agree that APORIA stores my name and email to run my account. <span className="spec text-mute">(required)</span>
        </Check>
        <Check name="marketing">Email me occasional news and offers. <span className="spec text-mute">(optional, you can change this any time)</span></Check>
      </fieldset>
      <Status error={error} />
      <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Creating account…" : "Create account"}</Button>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setBusy(true);
        setError("");
        const { error: err } = await authClient.requestPasswordReset({ email: field(fd, "email"), redirectTo: "/reset-password" });
        setBusy(false);
        if (rateLimited(err)) return setError("Too many requests. Wait a few minutes and try again.");
        setSent(true); // identical outcome whether or not the account exists
      }}
    >
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Status error={error} info={sent ? "If an account exists for that email, a reset link is on its way. The link works for 1 hour." : undefined} />
      <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const password = String(new FormData(e.currentTarget).get("password") ?? "");
        const problem = validatePassword(password);
        if (problem) return setError(problem);
        setBusy(true);
        setError("");
        const { error: err } = await authClient.resetPassword({ newPassword: password, token });
        if (err) {
          setError(rateLimited(err) ? "Too many attempts. Wait a few minutes." : err.message || "This reset link is invalid or has expired. Request a new one.");
          setBusy(false);
          return;
        }
        router.replace("/login?reset=1");
      }}
    >
      <Field label="New password" name="password" type="password" autoComplete="new-password" hint={`At least ${PASSWORD_MIN} characters. Signing in elsewhere will be ended.`} />
      <Status error={error} />
      <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Saving…" : "Set new password"}</Button>
    </form>
  );
}

export function ResendVerification({ email, next, devInboxHref }: { email: string; next: string; devInboxHref?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "sent" | "limited" | "error">("idle");
  return (
    <div className="space-y-3">
      <Button
        type="button"
        size="lg"
        variant="outline"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          const { error } = await authClient.sendVerificationEmail({ email, callbackURL: safeNext(next, "/account") });
          setState(rateLimited(error) ? "limited" : error ? "error" : "sent");
        }}
      >
        {state === "busy" ? "Sending…" : "Send verification email again"}
      </Button>
      <div aria-live="polite">
        {state === "sent" && (
          <p role="status" className="spec rounded-(--radius-card) bg-sand px-4 py-3">
            {devInboxHref ? <>Sent to the development inbox. <Link href={devInboxHref} className="underline">Open it</Link>. Earlier links stop working.</> : <>Sent. Check your inbox (and spam folder). Earlier links stop working.</>}
          </p>
        )}
        {state === "limited" && <p role="alert" className="text-sm text-coral-deep">Too many requests. Wait a few minutes before asking again.</p>}
        {state === "error" && <p role="alert" className="text-sm text-coral-deep">We could not send that email. Try again shortly.</p>}
      </div>
    </div>
  );
}

export function ConfirmEmailForm({ token, next }: { token: string; next: string }) {
  const [state, action, pending] = useActionState(confirmEmail, null);
  if (state?.ok) {
    return (
      <div className="space-y-4">
        <p role="status" className="spec rounded-(--radius-card) bg-sand px-4 py-3">Email confirmed. You can now place orders.</p>
        <Link href={next} className="inline-flex h-12 items-center rounded-full bg-ink px-6 text-ivory">Continue</Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {state && !state.ok && <p role="alert" className="rounded-(--radius-card) border border-coral-deep bg-card px-4 py-3 text-sm text-coral-deep">{state.error}</p>}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>{pending ? "Confirming…" : "Confirm email address"}</Button>
    </form>
  );
}

export function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await authClient.signOut();
        router.replace("/");
        router.refresh();
      }}
    >
      Sign out
    </button>
  );
}
