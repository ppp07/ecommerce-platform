import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <>
      <h1 className="display-lg text-display-lg">My account</h1>
      <section aria-labelledby="profile-title" className="rounded-(--radius-tile) bg-sand p-6">
        <h2 id="profile-title" className="font-display text-xl font-bold">Profile</h2>
        <dl className="mt-3 grid gap-2 sm:grid-cols-2">
          <div><dt className="spec text-mute">Name</dt><dd>{user.name}</dd></div>
          <div><dt className="spec text-mute">Email</dt><dd>{user.email} <span className="spec ml-1 rounded-full bg-ink px-2 py-0.5 text-ivory">{user.emailVerified ? "Verified" : "Not verified"}</span></dd></div>
          <div><dt className="spec text-mute">Marketing email</dt><dd>{user.marketingConsent ? "Subscribed" : "Off"}</dd></div>
        </dl>
      </section>
      <section aria-labelledby="recent-title">
        <h2 id="recent-title" className="display-md text-display-md">Recent orders</h2>
        <p className="mt-3 text-mute">No orders yet.</p>
        <Link href="/shop" className={`${buttonVariants({ variant: "outline", size: "sm" })} mt-4`}>Browse the shop</Link>
      </section>
    </>
  );
}
