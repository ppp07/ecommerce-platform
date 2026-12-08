/**
 * Safety rail for every database write path (migrate, seed, tests that write).
 * Refuses to run unless the Neon branch pulled into the environment is explicitly allow-listed,
 * or the database is a local/CI Postgres on this machine (no Neon branch set, every URL on localhost).
 * The production/default branch can never be used from here. Prints branch names only, never URLs.
 */
const DEFAULT_ALLOWED = ["dev"];

export function allowedBranches(): string[] {
  const raw = process.env.DB_ALLOWED_BRANCHES;
  return (raw ? raw.split(",") : DEFAULT_ALLOWED).map((s) => s.trim()).filter(Boolean);
}

/**
 * True only when every configured connection string points at this machine (a throwaway local or CI
 * Postgres). Unparseable values count as NOT local. A Neon host can never pass.
 */
export function isLocalDatabase(): boolean {
  const urls = [process.env.DATABASE_URL, process.env.DATABASE_URL_UNPOOLED].filter((u): u is string => !!u);
  if (urls.length === 0) return false;
  return urls.every((u) => {
    try {
      return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(u).hostname);
    } catch {
      return false;
    }
  });
}

export function assertSafeBranch(): string {
  const branch = process.env.NEON_BRANCH;
  // CI runs against a Postgres service container. Allowed only when no Neon branch is declared at all.
  if (branch === undefined && isLocalDatabase()) return "local";
  if (!branch) {
    throw new Error("Refusing to touch the database: NEON_BRANCH is not set. Run `neon checkout dev` first.");
  }
  if (/^(production|prod|main|master)$/i.test(branch) || !allowedBranches().includes(branch)) {
    throw new Error(`Refusing to touch the database: Neon branch "${branch}" is not allow-listed (${allowedBranches().join(", ")}). Run \`neon checkout dev\`.`);
  }
  return branch;
}
