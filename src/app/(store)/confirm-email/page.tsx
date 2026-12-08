import type { Metadata } from "next";
import Link from "next/link";

import { ConfirmEmailForm } from "@/components/account/auth-forms";
import { AuthShell } from "@/components/account/auth-shell";
import { isVerificationTokenValid } from "@/lib/auth/email-verification";
import { safeNext } from "@/lib/auth/safe-next";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false }, referrer: "no-referrer" };

/**
 * Opening the link only SHOWS this page; the address is confirmed when the button is pressed. That keeps
 * mail scanners and link previews (which fetch links automatically) from using up the single-use token, and
 * means the link alone never signs anyone in.
 */
export default async function ConfirmEmailPage({ searchParams }: PageProps<"/confirm-email">) {
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : "";
  const next = safeNext(sp.next, "/account");
  const valid = await isVerificationTokenValid(token);
  return valid ? (
    <AuthShell title="Confirm your email" intro="One more step: confirm this address to be able to place orders." footer={<>If you did not create an APORIA account, close this page.</>}>
      <ConfirmEmailForm token={token} next={next} />
    </AuthShell>
  ) : (
    <AuthShell
      title="This link no longer works"
      intro="It is invalid, has expired (links last 24 hours) or was already used."
      footer={<>Already confirmed? <Link href="/login" className="underline">Sign in</Link>.</>}
    >
      <Link href="/account" className="underline">Sign in and request a new verification email</Link>
    </AuthShell>
  );
}
