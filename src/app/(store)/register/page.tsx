import type { Metadata } from "next";
import Link from "next/link";

import { AuthForm } from "@/components/account/auth-forms";
import { AuthShell } from "@/components/account/auth-shell";

export const metadata: Metadata = { title: "Create account" };

export default function RegisterPage() {
  return (
    <AuthShell title="Create account" intro="Save your cart and wishlist, and track your orders." footer={<>Already have an account? <Link href="/login" className="underline underline-offset-4">Sign in</Link>.</>}>
      <AuthForm kind="register" />
    </AuthShell>
  );
}
