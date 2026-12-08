import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { LoginForm } from "@/components/account/auth-forms";
import { AuthShell } from "@/components/account/auth-shell";
import { safeNext } from "@/lib/auth/safe-next";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  if (await getCurrentUser()) redirect(next);
  const reset = sp.reset === "1";
  return (
    <AuthShell
      title="Sign in"
      intro="Welcome back."
      notice={reset ? <p role="status" className="spec rounded-(--radius-card) bg-sand px-4 py-3">Password updated. Sign in with your new password.</p> : undefined}
      footer={<>New to APORIA? <Link href={`/register?next=${encodeURIComponent(next)}`} className="underline underline-offset-4">Create an account</Link>.</>}
    >
      <LoginForm next={next} />
    </AuthShell>
  );
}
