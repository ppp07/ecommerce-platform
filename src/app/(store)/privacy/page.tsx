import type { Metadata } from "next";

import { PageHeader } from "@/components/page/page-header";

export const metadata: Metadata = { title: "Privacy notice" };

export default function PrivacyPage() {
  return (
    <>
      <PageHeader title="Privacy notice" intro="What APORIA stores, why, and the choices you have." crumbs={[{ label: "Home", href: "/" }, { label: "Privacy" }]} />
      <article className="container-wide max-w-3xl space-y-8 pb-20 text-lg leading-relaxed">
        <p className="spec rounded-(--radius-card) border border-ink px-4 py-3">APORIA is a demonstration store. No real products are sold, no payment is taken, and nothing you enter should be real payment data. This notice describes how the demonstration handles the account data you do enter.</p>
        <section><h2 className="display-md text-display-md">What we store</h2>
          <ul className="mt-3 list-disc space-y-1 pl-6">
            <li>Account: your name, email address and a password hash (never the password itself).</li>
            <li>Shopping: your cart, wishlist, saved addresses and test orders, so they follow you across devices.</li>
            <li>Security: sign-in sessions (with the device and IP address that created them) so we can keep you signed in and let you sign out everywhere.</li>
          </ul></section>
        <section><h2 className="display-md text-display-md">Why</h2>
          <p className="mt-3">To run your account and the demonstration checkout. This is the only purpose you agree to when you tick the privacy box at registration.</p></section>
        <section><h2 className="display-md text-display-md">Marketing email is optional and off by default</h2>
          <p className="mt-3">We only send news or offers if you tick the optional marketing box, and we record when you did. You can change this on your account page at any time. Account emails (verification, password reset, order updates) are not marketing.</p></section>
        <section><h2 className="display-md text-display-md">Your choices</h2>
          <p className="mt-3">You can update your name, phone number, addresses and marketing choice from your account. To access or delete your data, contact the store owner; deletion removes your account, cart, wishlist and addresses.</p></section>
        <section><h2 className="display-md text-display-md">Cookies</h2>
          <p className="mt-3">One essential, http-only cookie keeps you signed in. We do not use advertising or analytics cookies. Your guest cart and wishlist are kept in your browser until you sign in.</p></section>
      </article>
    </>
  );
}
