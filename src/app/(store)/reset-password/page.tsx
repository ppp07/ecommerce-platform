import type { Metadata } from "next";
import Link from "next/link";

import { ResetPasswordForm } from "@/components/account/auth-forms";
import { AuthShell } from "@/components/account/auth-shell";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : "";
  const bad = !token || sp.error === "INVALID_TOKEN";
  return (
    <AuthShell title="Choose a new password" intro={bad ? "This reset link is invalid or has expired." : "Pick a new password for your account."} footer={<Link href="/forgot-password" className="underline underline-offset-4">Request a new reset link</Link>}>
      {bad ? <p role="alert" className="text-coral-deep">Reset links work once and expire after 1 hour.</p> : <ResetPasswordForm token={token} />}
    </AuthShell>
  );
}
