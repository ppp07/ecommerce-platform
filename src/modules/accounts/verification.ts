"use server";

import { consumeVerificationToken } from "@/lib/auth/email-verification";

export type ConfirmResult = { ok: true } | { ok: false; error: string };

/** One message for unknown, expired and already-used tokens, so the response teaches an attacker nothing. */
export async function confirmEmail(_prev: ConfirmResult | null, fd: FormData): Promise<ConfirmResult> {
  const ok = await consumeVerificationToken(fd.get("token"));
  return ok ? { ok: true } : { ok: false, error: "This link is invalid, has expired or was already used. Request a new one from your account." };
}
