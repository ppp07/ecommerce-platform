import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Email abstraction. Production sends through Resend's REST API (`RESEND_API_KEY`, `EMAIL_FROM`).
 * Without credentials:
 *  - development and tests write each message as JSON to `.data/outbox/` (git-ignored), so
 *    verification and reset links work with no external account;
 *  - production does NOT send, logs one line (no message content) and reports `delivered: false`.
 */
export type Email = { to: string; subject: string; html: string; text: string };
export type SendResult = { delivered: boolean; transport: "resend" | "outbox" | "none" };

const OUTBOX = join(process.cwd(), ".data", "outbox");

export async function sendEmail(mail: Email): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (key && from) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Email provider rejected the message (${res.status}).`);
    return { delivered: true, transport: "resend" };
  }
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_OUTBOX !== "1") {
    console.error("[email] RESEND_API_KEY / EMAIL_FROM not configured: message not sent.");
    return { delivered: false, transport: "none" };
  }
  await mkdir(OUTBOX, { recursive: true });
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`;
  await writeFile(join(OUTBOX, name), JSON.stringify({ ...mail, createdAt: new Date().toISOString() }, null, 2));
  if (process.env.NODE_ENV !== "production") console.log(`[email:dev] "${mail.subject}" to ${mail.to} written to .data/outbox/${name}`);
  return { delivered: true, transport: "outbox" };
}
