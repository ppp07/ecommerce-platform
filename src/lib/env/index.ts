import { resolveEnv, validateEnv, type ResolvedEnv } from "./validate";

export { EnvValidationError, envMode, validateEnv, type EnvIssue, type EnvMode, type ResolvedEnv } from "./validate";

/**
 * Runtime accessor for validated configuration. SERVER CODE ONLY (never import from a client component: a test
 * enforces that). Resolved once per server process and cached.
 *
 * During `next build` it never throws: a build must not need runtime configuration (no database, no secrets), and
 * nothing at build time reads these values for a decision that matters. Runtime validation runs at server start
 * (`src/instrumentation.ts`) and again here on first use, so a misconfigured server fails closed with the variable NAME,
 * never the value.
 */
const isBuild = () => process.env.NEXT_PHASE === "phase-production-build";

let cached: ResolvedEnv | undefined;

export function getEnv(): ResolvedEnv {
  if (isBuild()) return validateEnv(process.env).value;
  return (cached ??= resolveEnv(process.env).value);
}

/** Server start: throw on any problem, log warnings (names and reasons only). */
export function assertRuntimeEnv(): ResolvedEnv {
  const result = resolveEnv(process.env);
  cached = result.value;
  for (const w of result.warnings) console.warn(`[env] ${w.name}: ${w.problem}`);
  return result.value;
}

/** Tests only. */
export const resetEnvCache = () => {
  cached = undefined;
};
