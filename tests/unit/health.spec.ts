import { expect, test } from "@playwright/test";

import { checkReadiness, resetHealthCache, type HealthDeps } from "../../src/lib/health";

const CANARY = "postgresql://user:canarypass@db.example.test/app";
function deps(over: Partial<HealthDeps> = {}) {
  const calls = { ping: 0, logs: [] as string[] };
  let t = 1_000_000;
  const d: HealthDeps = {
    validateEnvironment: () => undefined,
    databaseConfigured: () => true,
    pingDatabase: async () => void calls.ping++,
    now: () => t,
    log: (c) => calls.logs.push(c),
    ...over,
  };
  return { d, calls, advance: (ms: number) => (t += ms) };
}
test.beforeEach(resetHealthCache);

test("ready when the environment is valid and the database answers", async () => {
  const { d } = deps();
  expect(await checkReadiness(d)).toEqual({ status: "ready", checks: { environment: "ok", database: "ok" } });
});
test("unready when the database rejects; the error text never appears in the result or the log", async () => {
  const { d, calls } = deps({ pingDatabase: async () => { throw new Error(`connect failed to ${CANARY}`); } });
  const r = await checkReadiness(d);
  expect(r).toEqual({ status: "unready", checks: { environment: "ok", database: "fail" } });
  expect(JSON.stringify([r, calls.logs])).not.toContain("canarypass");
});
test("unready on a database timeout, within the limit", async () => {
  const { d } = deps({ pingDatabase: () => new Promise<void>(() => undefined) });
  const started = Date.now();
  const r = await checkReadiness(d);
  expect(r.checks.database).toBe("timeout");
  expect(r.status).toBe("unready");
  expect(Date.now() - started).toBeLessThan(3_500);
});
test("unready when the environment is invalid, without leaking which variable", async () => {
  const { d } = deps({ validateEnvironment: () => { throw new Error("BETTER_AUTH_SECRET missing"); } });
  const r = await checkReadiness(d);
  expect(r).toEqual({ status: "unready", checks: { environment: "fail", database: "ok" } });
  expect(JSON.stringify(r)).not.toContain("BETTER_AUTH");
});
test("no database configured (development only): ready, reported as not_configured", async () => {
  const { d } = deps({ databaseConfigured: () => false });
  expect(await checkReadiness(d)).toEqual({ status: "ready", checks: { environment: "ok", database: "not_configured" } });
});
test("results are cached so polling cannot become database load; failures expire sooner", async () => {
  const { d, calls, advance } = deps();
  await Promise.all(Array.from({ length: 50 }, () => checkReadiness(d)));
  expect(calls.ping).toBe(1); // concurrent callers share one check
  advance(4_000);
  await checkReadiness(d);
  expect(calls.ping).toBe(1);
  advance(1_500);
  await checkReadiness(d);
  expect(calls.ping).toBe(2);
  resetHealthCache();
  const bad = deps({ pingDatabase: async () => { throw new Error("x"); } });
  await checkReadiness(bad.d);
  bad.advance(2_100);
  await checkReadiness(bad.d);
  expect(bad.calls.logs.length).toBe(1); // and the log is throttled
});
test("a recovered database is noticed after the short failure cache", async () => {
  let up = false;
  const { d, advance } = deps({ pingDatabase: async () => { if (!up) throw new Error("down"); } });
  expect((await checkReadiness(d)).status).toBe("unready");
  up = true;
  advance(2_100);
  expect((await checkReadiness(d)).status).toBe("ready");
});
