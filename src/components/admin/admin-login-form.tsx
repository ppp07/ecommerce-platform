"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";
import { isStaffRole } from "@/lib/permissions";

const INPUT = "min-h-12 w-full rounded-(--radius-card) border border-ink bg-card px-4 outline-offset-4";

export function AdminLoginForm({ signedInAsCustomer }: { signedInAsCustomer: boolean }) {
  const router = useRouter();
  const [error, setError] = useState(signedInAsCustomer ? "This account does not have admin access." : "");
  const [busy, setBusy] = useState(false);
  const emailId = useId();
  const passId = useId();
  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setBusy(true);
        setError("");
        const { data, error: err } = await authClient.signIn.email({ email: String(fd.get("email") ?? "").trim(), password: String(fd.get("password") ?? "") });
        if (err || !data) {
          setError(err?.status === 429 ? "Too many attempts. Wait a minute and try again." : err?.status === 403 && err.code === "ACCOUNT_DISABLED" ? "This account has been disabled." : "Email or password is incorrect.");
          setBusy(false);
          return;
        }
        // The server decides authorization; this only avoids leaving a customer session on the admin screen.
        const role = (data.user as { role?: string }).role;
        if (!isStaffRole(role)) {
          await authClient.signOut();
          setError("This account does not have admin access.");
          setBusy(false);
          return;
        }
        router.replace("/admin");
        router.refresh();
      }}
    >
      <div>
        <label htmlFor={emailId} className="mb-1.5 block font-medium">Email</label>
        <input id={emailId} name="email" type="email" autoComplete="username" required className={INPUT} spellCheck={false} />
      </div>
      <div>
        <label htmlFor={passId} className="mb-1.5 block font-medium">Password</label>
        <input id={passId} name="password" type="password" autoComplete="current-password" required className={INPUT} />
      </div>
      <div aria-live="polite">{error && <p role="alert" className="text-sm text-coral-deep">{error}</p>}</div>
      <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
    </form>
  );
}
