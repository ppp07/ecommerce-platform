/**
 * Liveness and readiness (Day 41). Two different questions:
 *  - LIVENESS ("is the process answering?") touches nothing: no database, no configuration. A database outage must never
 *    make a platform restart healthy instances, so it must not be able to fail liveness.
 *  - READINESS ("can this instance serve customers?") checks the two things every page needs: valid configuration and a
 *    reachable database. Failing it should take the instance out of rotation, not kill it.
 * Responses carry coarse states only ("ok" / "fail" / "timeout"); the reason goes to the structured log as a short code,
 * never a message, URL, variable value or stack. The result is cached for a few seconds and shared by concurrent callers, so
 * a monitor (or an attacker) polling it cannot turn it into database load.
 */
export type CheckState = "ok" | "fail" | "timeout" | "not_configured";
export type Readiness = { status: "ready" | "unready"; checks: { environment: "ok" | "fail"; database: CheckState } };

export type HealthDeps = {
  /** Throws when the configuration is invalid for this mode. */
  validateEnvironment: () => void;
  databaseConfigured: () => boolean;
  /** Resolves when `SELECT 1` succeeds; rejects otherwise. */
  pingDatabase: () => Promise<void>;
  now: () => number;
  log: (code: string) => void;
};

export const READY_TIMEOUT_MS = 2_000;
export const READY_CACHE_OK_MS = 5_000;
export const READY_CACHE_FAIL_MS = 2_000;
const LOG_EVERY_MS = 30_000;

let cached: { at: number; ttl: number; value: Readiness } | undefined;
let inflight: Promise<Readiness> | undefined;
let lastLogged = 0;

export const resetHealthCache = () => {
  cached = undefined;
  inflight = undefined;
  lastLogged = 0;
};

async function withTimeout(work: Promise<void>, ms: number): Promise<"ok" | "timeout"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((res) => {
    timer = setTimeout(() => res("timeout"), ms);
  });
  try {
    return await Promise.race([work.then(() => "ok" as const), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function compute(d: HealthDeps): Promise<Readiness> {
  let environment: "ok" | "fail" = "ok";
  try {
    d.validateEnvironment();
  } catch {
    environment = "fail";
  }
  let database: CheckState;
  if (!d.databaseConfigured()) database = environment === "fail" ? "fail" : "not_configured"; // dev/local only: strict production refuses to start without it
  else {
    try {
      database = await withTimeout(d.pingDatabase(), READY_TIMEOUT_MS);
    } catch {
      database = "fail";
    }
  }
  const ready = environment === "ok" && (database === "ok" || database === "not_configured");
  if (!ready && d.now() - lastLogged > LOG_EVERY_MS) {
    lastLogged = d.now();
    d.log(`environment=${environment} database=${database}`);
  }
  return { status: ready ? "ready" : "unready", checks: { environment, database } };
}

export function checkReadiness(d: HealthDeps): Promise<Readiness> {
  const t = d.now();
  if (cached && t - cached.at < cached.ttl) return Promise.resolve(cached.value);
  return (inflight ??= compute(d)
    .then((value) => {
      cached = { at: d.now(), ttl: value.status === "ready" ? READY_CACHE_OK_MS : READY_CACHE_FAIL_MS, value };
      return value;
    })
    .finally(() => {
      inflight = undefined;
    }));
}
