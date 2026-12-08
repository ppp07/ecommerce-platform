import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const OUTBOX = join(process.cwd(), ".data", "outbox");

type Mail = { to: string; subject: string; html: string; text: string; createdAt: string };

function all(): Mail[] {
  if (!existsSync(OUTBOX)) return [];
  return readdirSync(OUTBOX).sort().map((f) => JSON.parse(readFileSync(join(OUTBOX, f), "utf8")) as Mail);
}

/** Polls the development outbox for the newest message to `to` whose subject contains `subject`. */
export async function waitForEmail(to: string, subject: string, { after = 0, timeout = 15_000 } = {}): Promise<Mail> {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const hit = all().filter((m) => m.to === to && m.subject.includes(subject) && Date.parse(m.createdAt) >= after).pop();
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No "${subject}" email for ${to} within ${timeout}ms`);
}

export const linkIn = (mail: Mail): string => {
  const m = mail.text.match(/https?:\/\/\S+/);
  if (!m) throw new Error("No link in email");
  return m[0];
};
