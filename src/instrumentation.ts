/**
 * Runs once when a server instance starts (not during `next build`). A production server with a missing or malformed
 * required variable stops here with a message that names the variable, instead of failing later on some request.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { assertRuntimeEnv } = await import("./lib/env");
  assertRuntimeEnv();
}
