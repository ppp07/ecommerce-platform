import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ResendVerification } from "@/components/account/auth-forms";
import { AuthShell } from "@/components/account/auth-shell";
import { safeNext } from "@/lib/auth/safe-next";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Verify your email", robots: { index: false } };

export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const sp = await searchParams;
  const next = safeNext(sp.next, "/account");
  const user = await requireUser(`/verify-email?next=${encodeURIComponent(next)}`);
  if (user.emailVerified) redirect(next);
  return (
    <AuthShell
      title="Verify your email"
      intro={`We sent a verification link to ${user.email}. Open it to confirm this address. You need a verified email to place orders.`}
      notice={sp.sent === "1" ? <p role="status" className="spec rounded-(--radius-card) bg-sand px-4 py-3">Account created. You are signed in.</p> : undefined}
      footer={<>You can keep browsing and saving items while you wait.</>}
    >
      <ResendVerification email={user.email} next={next} />
    </AuthShell>
  );
}
