import type { Metadata } from "next";
import Link from "next/link";

import { PaymentBadge, StatusBadge } from "@/components/account/order-ui";
import { Price } from "@/components/store/price";
import { buttonVariants } from "@/components/ui/button";
import { DEMO_ACCOUNT, ordersFor } from "@/modules/accounts/demo-customers";

export const metadata: Metadata = { title: "My account" };

export default function AccountPage() {
  const orders = ordersFor(DEMO_ACCOUNT.id);
  return (
    <>
      <h1 className="display-lg text-display-lg">My account</h1>
      <section aria-labelledby="profile-title" className="rounded-(--radius-tile) bg-sand p-6">
        <h2 id="profile-title" className="font-display text-xl font-bold">Profile (sample)</h2>
        <dl className="mt-3 grid gap-2 sm:grid-cols-2">
          <div><dt className="spec text-mute">Name</dt><dd>{DEMO_ACCOUNT.name}</dd></div>
          <div><dt className="spec text-mute">Email</dt><dd>{DEMO_ACCOUNT.email}</dd></div>
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/login" className={buttonVariants({ variant: "outline", size: "sm" })}>Sign in</Link>
          <Link href="/register" className={buttonVariants({ variant: "ghost", size: "sm" })}>Create account</Link>
        </div>
      </section>
      <section aria-labelledby="recent-title">
        <div className="flex items-baseline justify-between"><h2 id="recent-title" className="display-md text-display-md">Recent orders</h2><Link href="/account/orders" className="underline underline-offset-4">All orders</Link></div>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/account/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-3 py-4 hover:bg-sand/60">
                <span><span className="font-medium">{o.number}</span> <span className="spec text-mute">· {o.placedAt}</span></span>
                <span className="flex items-center gap-2"><StatusBadge status={o.status} /><PaymentBadge status={o.paymentStatus} /><Price paise={o.totalPaise} /></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
