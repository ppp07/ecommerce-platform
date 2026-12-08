/**
 * Safety rail for every database write path (migrate, seed, tests that write).
 * Refuses to run unless the Neon branch pulled into the environment is explicitly allow-listed.
 * The production/default branch can never be used from here. Prints branch names only, never URLs.
 */
const DEFAULT_ALLOWED = ["dev"];

export function allowedBranches(): string[] {
  const raw = process.env.DB_ALLOWED_BRANCHES;
  return (raw ? raw.split(",") : DEFAULT_ALLOWED).map((s) => s.trim()).filter(Boolean);
}

export function assertSafeBranch(): string {
  const branch = process.env.NEON_BRANCH;
  if (!branch) {
    throw new Error("Refusing to touch the database: NEON_BRANCH is not set. Run `neon checkout dev` first.");
  }
  if (/^(production|prod|main|master)$/i.test(branch) || !allowedBranches().includes(branch)) {
    throw new Error(`Refusing to touch the database: Neon branch "${branch}" is not allow-listed (${allowedBranches().join(", ")}). Run \`neon checkout dev\`.`);
  }
  return branch;
}
