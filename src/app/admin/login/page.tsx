import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AdminLoginForm } from "@/components/admin/admin-login-form";
import { getCurrentUser } from "@/lib/auth/session";
import { isStaffRole } from "@/lib/permissions";

export const metadata: Metadata = { title: "Admin sign in", robots: { index: false, follow: false } };

export default async function AdminLoginPage() {
  const user = await getCurrentUser();
  if (user && isStaffRole(user.role)) redirect("/admin");
  return (
    <main className="grid min-h-dvh place-items-center bg-[#efece2] p-6 text-ink">
      <div className="w-full max-w-md rounded-(--radius-tile) bg-ivory p-8 shadow-sm">
        <p className="font-display text-2xl font-extrabold tracking-tight">APORIA <span className="spec ml-1 rounded bg-coral px-1.5 py-0.5 align-middle text-ink">admin</span></p>
        <h1 className="display-md mt-6 text-display-md">Staff sign in</h1>
        <p className="mt-2 text-mute">Administrator and staff accounts only. There is no public admin registration.</p>
        <div className="mt-6"><AdminLoginForm signedInAsCustomer={Boolean(user)} /></div>
      </div>
    </main>
  );
}
