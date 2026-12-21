/**
 * Runs once when a server instance starts (not during `next build`). A production server with a missing or malformed required
 * variable reports it here, loudly and by variable NAME (never the value).
 *
 * It deliberately does NOT throw. A throwing `register()` makes Next.js answer every request with a bare 500, including the
 * liveness and readiness endpoints, so an operator could not tell "misconfigured" from "dead". Failing closed does not
 * depend on this hook: auth, the database client, the catalogue and the root layout each validate the configuration on use
 * and refuse to work (tests/build). Readiness then answers 503 {environment: "fail"} while liveness stays 200.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { assertRuntimeEnv } = await import("./lib/env");
  try {
    assertRuntimeEnv();
  } catch (e) {
    console.error(`[env] ${e instanceof Error ? e.message : "invalid environment configuration"}`);
  }
}
