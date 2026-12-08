import { AccountNav } from "@/components/account/account-nav";
import { ResendVerification } from "@/components/account/auth-forms";
import { requireUser } from "@/lib/auth/session";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  // Defence in depth: every account page also calls requireUser(); a layout alone is not enough.
  const user = await requireUser();
  return (
    <div className="container-wide grid gap-8 py-10 lg:grid-cols-[14rem_1fr] lg:py-14">
      <aside className="space-y-4">
        <AccountNav />
      </aside>
      <div className="min-w-0 space-y-6">
        {!user.emailVerified && (
          <div role="note" className="space-y-3 rounded-(--radius-card) border border-ink bg-lime px-4 py-4 text-ink">
            <p className="font-medium">Verify your email to place orders.</p>
            <p className="text-sm">We sent a link to {user.email}. You can browse, save items and manage your account in the meantime.</p>
            <ResendVerification email={user.email} next="/account" />
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
