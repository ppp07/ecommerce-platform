import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { RegisterForm } from "@/components/account/auth-forms";
import { AuthShell } from "@/components/account/auth-shell";
import { safeNext } from "@/lib/auth/safe-next";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  if (await getCurrentUser()) redirect(next);
  return (
    <AuthShell
      title="Create account"
      intro="Save your cart and wishlist, and track your orders."
      notice={<p role="note" className="spec rounded-(--radius-card) border border-ink px-4 py-3">APORIA is a demonstration store. Orders are test orders and no payment is taken.</p>}
      footer={<>Already have an account? <Link href={`/login?next=${encodeURIComponent(next)}`} className="underline underline-offset-4">Sign in</Link>.</>}
    >
      <RegisterForm next={next} />
    </AuthShell>
  );
}
