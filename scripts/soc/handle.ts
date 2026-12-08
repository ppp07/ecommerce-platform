/**
 * Prints the SOC-Lite account handle for an email, so an analyst can tie a `metadata.username` back to an account.
 *   pnpm soc:handle someone@example.com
 * It must run with the same SOC_PSEUDONYM_SECRET (or BETTER_AUTH_SECRET) as the deployment that produced the events,
 * so pass it in the environment yourself (SOC_PSEUDONYM_SECRET=... pnpm soc:handle ...); this script reads nothing from disk.
 */
import { accountHandle } from "../../src/lib/security-events/pseudonym";

const email = process.argv[2];
if (!email || !email.includes("@")) {
  console.error("usage: pnpm soc:handle <email>");
  process.exit(2);
}
if (!process.env.SOC_PSEUDONYM_SECRET && !process.env.BETTER_AUTH_SECRET) console.error("warning: no secret in the environment; this is the development handle.");
console.log(accountHandle(email));
