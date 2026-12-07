import type { Metadata } from "next";
import Link from "next/link";

import { AuthForm } from "@/components/account/auth-forms";
import { AuthShell } from "@/components/account/auth-shell";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <AuthShell title="Sign in" intro="Welcome back." footer={<>New to APORIA? <Link href="/register" className="underline underline-offset-4">Create an account</Link>.</>}>
      <AuthForm kind="login" />
    </AuthShell>
  );
}
