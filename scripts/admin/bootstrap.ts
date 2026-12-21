/**
 * First-admin bootstrap and role management. There is NO public admin registration; this is the only way
 * the first ADMIN comes to exist.
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" pnpm admin:bootstrap     # prompts for the password
 *   pnpm admin:promote you@example.com STAFF|ADMIN|CUSTOMER
 *
 * Safety: runs only against an allow-listed Neon branch (guard), refuses to bootstrap when an ADMIN already
 * exists, validates the password with the same policy as the app, and never prints or stores it anywhere
 * but the hashed `accounts.password` column. Do not put ADMIN_PASSWORD in a committed file.
 */
try {
  process.loadEnvFile(".env.local");
} catch {
  /* env may come from the shell */
}

import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";

import { hashPassword } from "better-auth/crypto";

import { validatePassword } from "@/lib/auth/password-policy";
import { getDb } from "@/lib/db";
import { ROLES, type Role } from "@/lib/permissions";
import { assertSafeBranch } from "../db/guard";

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const w = rl as unknown as { _writeToOutput: (s: string) => void };
    process.stdout.write(question);
    w._writeToOutput = () => {}; // do not echo the password
    rl.question("", (answer) => { rl.close(); process.stdout.write("\n"); resolve(answer); });
  });
}

async function bootstrap() {
  const db = getDb();
  if ((await db.user.count({ where: { role: "ADMIN" } })) > 0) {
    console.error("An ADMIN already exists. Refusing to bootstrap. Use `pnpm admin:promote <email> <ROLE>` to change roles.");
    process.exit(1);
  }
  const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { console.error("Set ADMIN_EMAIL to a valid email address."); process.exit(1); }
  const name = (process.env.ADMIN_NAME ?? "Administrator").trim().slice(0, 80);
  const password = process.env.ADMIN_PASSWORD ?? (await promptHidden("Password (hidden): "));
  const problem = validatePassword(password, email);
  if (problem) { console.error(`Password rejected: ${problem}`); process.exit(1); }
  if (await db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } })) {
    console.error("That email already has an account. Promote it instead: pnpm admin:promote <email> ADMIN");
    process.exit(1);
  }
  const hash = await hashPassword(password);
  const id = randomUUID().replace(/-/g, "");
  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.user.create({ data: { id, name, email, emailVerified: true, role: "ADMIN", privacyAcceptedAt: now } });
    await tx.account.create({ data: { id: randomUUID().replace(/-/g, ""), userId: id, accountId: id, providerId: "credential", password: hash } });
    await tx.auditLog.create({ data: { actorEmail: "cli:bootstrap", action: "admin.bootstrap", entity: "user", entityId: id, detail: { email } } });
  });
  console.log(`Created ADMIN ${email}. Sign in at /admin/login.`);
}

async function promote(email: string, role: string) {
  if (!(ROLES as readonly string[]).includes(role)) { console.error(`Role must be one of ${ROLES.join(", ")}.`); process.exit(1); }
  const db = getDb();
  const user = await db.user.findFirst({ where: { email: { equals: email.trim(), mode: "insensitive" } } });
  if (!user) { console.error("No account with that email."); process.exit(1); }
  if (user.role === "ADMIN" && user.status === "ACTIVE" && role !== "ADMIN" && (await db.user.count({ where: { role: "ADMIN", status: "ACTIVE" } })) === 1) {
    console.error("Refusing to demote the last ADMIN."); process.exit(1);
  }
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { role: role as Role } });
    await tx.session.deleteMany({ where: { userId: user.id } }); // role changes take effect on the next sign-in
    await tx.auditLog.create({ data: { actorEmail: "cli:promote", action: "user.role", entity: "user", entityId: user.id, detail: { from: user.role, to: role } } });
  });
  console.log(`${user.email} is now ${role}. Their sessions were ended.`);
}

async function main() {
  assertSafeBranch();
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === "promote") await promote(a ?? "", b ?? "");
  else await bootstrap();
  await getDb().$disconnect();
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
