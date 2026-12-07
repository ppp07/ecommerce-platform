import type { Metadata } from "next";
import Link from "next/link";

import { AuthForm } from "@/components/account/auth-forms";
import { AuthShell } from "@/components/account/auth-shell";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="Reset password" intro="Enter your email and we will send a reset link." footer={<>Remembered it? <Link href="/login" className="underline underline-offset-4">Back to sign in</Link>.</>}>
      <AuthForm kind="forgot" />
    </AuthShell>
  );
}
