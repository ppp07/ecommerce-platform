"use server";

import { consumeVerificationToken } from "@/lib/auth/email-verification";
import { reportSecurityEvent, requestContext } from "@/lib/soc/emit";

export type ConfirmResult = { ok: true } | { ok: false; error: string };

/** One message for unknown, expired and already-used tokens, so the response teaches an attacker nothing. */
export async function confirmEmail(_prev: ConfirmResult | null, fd: FormData): Promise<ConfirmResult> {
  const who = await consumeVerificationToken(fd.get("token"));
  const ctx = await requestContext({ method: "POST", path: "/confirm-email" });
  if (who) {
    reportSecurityEvent("email_verified", { ctx, userId: who.userId, attemptedEmail: who.email });
    return { ok: true };
  }
  reportSecurityEvent("email_verification_failed", { ctx, reason: "invalid_token" });
  return { ok: false, error: "This link is invalid, has expired or was already used. Request a new one from your account." };
}
