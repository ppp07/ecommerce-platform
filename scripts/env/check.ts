/**
 * `pnpm env:check [--production] [--no-file]`: validates the environment with the same rules the server uses at start-up
 * and prints VARIABLE NAMES and PROBLEMS only, never a value. Exit code 1 when anything is invalid.
 *
 *   --production   check as a production server would (sets NODE_ENV=production for the check only)
 *   --no-file      do not read .env.local; check the shell environment alone (what a CI job or Vercel provides)
 *
 * Without --no-file it loads .env.local into this process (as prisma.config.ts does) and never prints it.
 */
import { validateEnv } from "../../src/lib/env/validate";

const args = new Set(process.argv.slice(2));
if (!args.has("--no-file")) {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    /* no .env.local: check the shell environment alone */
  }
}
const env = { ...process.env, ...(args.has("--production") ? { NODE_ENV: "production" } : {}) };
const r = validateEnv(env);

console.log(`mode: ${r.value.mode}`);
for (const i of r.issues) console.log(`  ERROR    ${i.name}: ${i.problem}`);
for (const w of r.warnings) console.log(`  warning  ${w.name}: ${w.problem}`);
console.log(r.ok ? `ok (${r.warnings.length} warning(s))` : `${r.issues.length} problem(s)`);
process.exit(r.ok ? 0 : 1);
