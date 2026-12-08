import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ResendVerification } from "@/components/account/auth-forms";
import { AuthShell } from "@/components/account/auth-shell";
import { safeNext } from "@/lib/auth/safe-next";
import { requireUser } from "@/lib/auth/session";
import { devInboxAvailable, emailMode } from "@/lib/email";

export const metadata: Metadata = { title: "Verify your email", robots: { index: false } };

export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const sp = await searchParams;
  const next = safeNext(sp.next, "/account");
  const user = await requireUser(`/verify-email?next=${encodeURIComponent(next)}`);
  if (user.emailVerified) redirect(next);
  const mode = emailMode();
  const devInboxHref = devInboxAvailable() ? `/dev/outbox?to=${encodeURIComponent(user.email)}` : undefined;
  return (
    <AuthShell
      title="Verify your email"
      intro={mode === "resend" ? `We sent a verification link to ${user.email}. Open it to confirm this address. You need a verified email to place orders.` : `A verification link was prepared for ${user.email}. You need a verified email to place orders.`}
      notice={
        <div className="space-y-3">
          {sp.sent === "1" && <p role="status" className="spec rounded-(--radius-card) bg-sand px-4 py-3">Account created. You are signed in.</p>}
          {devInboxHref && (
            <p className="rounded-(--radius-card) border border-dashed border-ink px-4 py-3 text-sm">
              <strong>Development mode:</strong> no real email is sent from this machine. <Link href={devInboxHref} className="underline">Open the development inbox</Link> to find your verification link.
            </p>
          )}
          {mode === "unconfigured" && (
            <p role="alert" className="rounded-(--radius-card) border border-coral-deep px-4 py-3 text-sm text-coral-deep">Email delivery is not set up on this site yet, so no message could be sent. Please contact the store.</p>
          )}
        </div>
      }
      footer={<>You can keep browsing and saving items while you wait.</>}
    >
      <ResendVerification email={user.email} next={next} devInboxHref={devInboxHref} />
    </AuthShell>
  );
}
