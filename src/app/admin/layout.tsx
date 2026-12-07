import type { Metadata } from "next";

import { AdminNav } from "@/components/admin/admin-nav";

export const metadata: Metadata = { title: { default: "Admin (demo)", template: "%s — APORIA Admin (demo)" }, robots: { index: false, follow: false } };

/**
 * ADMIN SHELL: DEMO ONLY.
 * These routes have NO authentication or authorization in this milestone. Before any real
 * deployment they MUST be protected server-side (session + admin role check in middleware AND in
 * every server action/route handler), and every mutation audited. See docs/DATA-ARCHITECTURE.md.
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-[#efece2] text-ink lg:grid lg:grid-cols-[15rem_1fr]">
      <a href="#admin-main" className="sr-only z-[80] rounded-full bg-lime px-5 py-3 font-medium text-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <aside className="on-ink bg-ink p-4 text-ivory lg:sticky lg:top-0 lg:h-dvh lg:p-5">
        <p className="mb-4 font-display text-2xl font-extrabold tracking-tight lg:mb-8">APORIA <span className="spec ml-1 rounded bg-coral px-1.5 py-0.5 align-middle text-ink">admin</span></p>
        <AdminNav />
      </aside>
      <div className="min-w-0">
        <p role="note" className="spec bg-coral px-4 py-2 text-ink">
          DEMO ENVIRONMENT. Sample data only. No authentication, nothing is saved. These routes need server-side admin protection before real deployment.
        </p>
        <main id="admin-main" className="p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
