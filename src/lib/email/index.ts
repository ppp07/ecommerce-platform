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

/**
 * How mail leaves this server right now:
 *  - "resend": a real provider is configured (needs BOTH RESEND_API_KEY and EMAIL_FROM);
 *  - "dev-outbox": nothing is sent; messages are files readable at /dev/outbox (development, tests);
 *  - "unconfigured": production without a provider: nothing is sent and nothing is stored.
 */
export type EmailMode = "resend" | "dev-outbox" | "unconfigured";
export function emailMode(): EmailMode {
  if (process.env.RESEND_API_KEY && process.env.EMAIL_FROM) return "resend";
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_OUTBOX !== "1") return "unconfigured";
  return "dev-outbox";
}
/** The /dev/outbox page exists only outside production builds, whatever EMAIL_OUTBOX says. */
export const devInboxAvailable = () => process.env.NODE_ENV !== "production" && emailMode() === "dev-outbox";

export type OutboxMessage = Email & { createdAt: string; file: string };
/** Development only. Returns [] in production so a message (and its link) can never be listed there. */
export async function readOutbox(): Promise<OutboxMessage[]> {
  if (process.env.NODE_ENV === "production") return [];
  const { readdir, readFile } = await import("node:fs/promises");
  let files: string[] = [];
  try {
    files = (await readdir(OUTBOX)).filter((f) => /^[\w.-]+\.json$/.test(f));
  } catch {
    return [];
  }
  const out: OutboxMessage[] = [];
  for (const file of files) {
    try {
      out.push({ ...(JSON.parse(await readFile(join(OUTBOX, file), "utf8")) as Email & { createdAt: string }), file });
    } catch {
      /* skip unreadable files */
    }
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function sendEmail(mail: Email): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (emailMode() === "resend" && key && from) {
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
