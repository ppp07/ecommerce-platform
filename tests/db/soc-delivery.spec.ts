import { expect, test } from "@playwright/test";

import { createServer } from "node:http";

import { buildSecurityEvent } from "../../src/lib/security-events";
import { sendBatch } from "../../src/lib/soc/client";
import { socConfig } from "../../src/lib/soc/config";
import { reportSecurityEvent, resetThrottle } from "../../src/lib/soc/emit";
import { flushOutbox, whenIdle } from "../../src/lib/soc/flush";
import { socHealth } from "../../src/lib/soc/health";
import { claim, enqueue } from "../../src/lib/soc/outbox";
import { testDb } from "../helpers/db";
import { KEY, accept, startMock, type Handler } from "../helpers/soc-mock";

/**
 * Delivery behaviour against a MOCK receiver and the real outbox table (Neon dev branch, rows labelled environment "test").
 * These supplement, and do not replace, the end-to-end tests against a real SOC-Lite.
 */
test.describe.configure({ mode: "serial" });

const env = process.env as Record<string, string | undefined>;
const SAVED = ["SOC_LITE_URL", "SOC_LITE_API_KEY", "SOC_LITE_ENV", "SOC_LITE_ENABLED", "SOC_LITE_TIMEOUT_MS", "SOC_OUTBOX_MAX_PENDING", "NODE_ENV"] as const;
let saved: Record<string, string | undefined> = {};
const ctx = { ip: "203.0.113.45", userAgent: "ua" };

test.beforeEach(async () => {
  saved = Object.fromEntries(SAVED.map((k) => [k, env[k]]));
  env.SOC_LITE_ENV = "test";
  env.SOC_LITE_API_KEY = KEY;
  delete env.SOC_LITE_ENABLED;
  resetThrottle();
  await whenIdle(); // a previous test may have left background delivery running
  await testDb().securityEventOutbox.deleteMany({ where: { environment: "test" } });
});
test.afterEach(async () => {
  await whenIdle();
  for (const k of SAVED) { if (saved[k] === undefined) delete env[k]; else env[k] = saved[k]; }
  await testDb().securityEventOutbox.deleteMany({ where: { environment: "test" } });
});
test.afterAll(async () => testDb().$disconnect());

const evt = (extra: Record<string, unknown> = {}) => {
  const r = buildSecurityEvent("login_failed", { ctx, userId: "usr_t", ...extra });
  if (!r.ok) throw new Error("build");
  return r.event;
};
const rowOf = (id: string) => testDb().securityEventOutbox.findUniqueOrThrow({ where: { id } });
const later = async (id: string) => testDb().securityEventOutbox.update({ where: { id }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });

test.describe("configuration", () => {
  const cfg = (e: Record<string, string>) => socConfig({ ...e } as NodeJS.ProcessEnv);
  const key = "k".repeat(24);
  test("off when unset or disabled; misconfigured states are named, never silent", () => {
    expect(cfg({}).state).toBe("off");
    expect(cfg({ SOC_LITE_URL: "https://s.example", SOC_LITE_API_KEY: key, SOC_LITE_ENABLED: "0" }).state).toBe("off");
    expect(cfg({ SOC_LITE_URL: "https://s.example" })).toMatchObject({ state: "misconfigured", problems: ["key_missing"] });
    expect(cfg({ SOC_LITE_API_KEY: key })).toMatchObject({ state: "misconfigured", problems: ["url_missing"] });
    expect(cfg({ SOC_LITE_URL: "https://s.example", SOC_LITE_API_KEY: "short" }).problems).toEqual(["key_malformed"]);
    expect(cfg({ SOC_LITE_URL: "not a url", SOC_LITE_API_KEY: key }).problems).toEqual(["url_invalid"]);
    expect(cfg({ SOC_LITE_URL: "ftp://s.example", SOC_LITE_API_KEY: key }).problems).toEqual(["url_invalid"]);
    expect(cfg({ SOC_LITE_URL: "https://user:pw@s.example", SOC_LITE_API_KEY: key }).problems).toEqual(["url_has_credentials"]);
  });
  test("HTTPS is required in production except on loopback; the endpoint keeps any path prefix", () => {
    const base = { SOC_LITE_API_KEY: key, NODE_ENV: "production" };
    expect(cfg({ ...base, SOC_LITE_URL: "http://soc.example.com" }).problems).toEqual(["insecure_url"]);
    expect(cfg({ ...base, SOC_LITE_URL: "https://soc.example.com" }).endpoint?.href).toBe("https://soc.example.com/api/v1/ingest/events");
    expect(cfg({ ...base, SOC_LITE_URL: "http://127.0.0.1:8080" }).enabled).toBe(true);
    expect(cfg({ ...base, SOC_LITE_URL: "http://localhost:8080" }).enabled).toBe(true);
    expect(cfg({ ...base, SOC_LITE_URL: "https://x.example/soc" }).endpoint?.href).toBe("https://x.example/soc/api/v1/ingest/events");
    expect(cfg({ SOC_LITE_API_KEY: key, NODE_ENV: "development", SOC_LITE_URL: "http://soc.internal:8080" }).enabled).toBe(true);
    expect(cfg({ ...base, SOC_LITE_URL: "https://x.example", SOC_LITE_TIMEOUT_MS: "999999" }).timeoutMs).toBe(15_000);
  });
});

test.describe("response handling", () => {
  const send = async (h: Handler, n = 1, extra: Record<string, string> = {}) => {
    const mock = await startMock(h);
    env.SOC_LITE_URL = mock.url;
    for (const [k, v] of Object.entries(extra)) env[k] = v;
    const out = await sendBatch(socConfig(), Array.from({ length: n }, () => evt()));
    await mock.close();
    return { out, mock };
  };
  test("201 with matching counts is a success", async () => {
    const { out, mock } = await send(accept, 3);
    expect(out).toEqual({ kind: "ok", sent: [0, 1, 2], rejected: [], failed: [] });
    expect(mock.seen[0].headers["x-api-key"]).toBe(KEY);
    expect(mock.seen[0].url).toBe("/api/v1/ingest/events");
    expect(mock.seen[0].method).toBe("POST");
  });
  test("207 separates rejected (never retried) from failed (retry)", async () => {
    const { out } = await send(() => ({ status: 207, body: { accepted: 1, duplicates: 0, rejected: 1, failed: 1, errors: [{ index: 1, errors: [{ loc: ["metadata"], msg: "bad" }] }, { index: 2, errors: [{ loc: [], msg: "not stored (storage error); safe to retry" }] }], errors_truncated: false } }), 3);
    expect(out).toEqual({ kind: "ok", sent: [0], rejected: [{ index: 1, code: "metadata" }], failed: [2] });
  });
  test("a reply whose counts do not account for our events is NOT treated as delivered", async () => {
    expect((await send(() => ({ status: 201, body: { accepted: 1, duplicates: 0, rejected: 0, failed: 0, errors: [] } }), 3)).out).toEqual({ kind: "retry", code: "bad_response" });
    expect((await send(() => ({ status: 201, body: "garbage" }), 1)).out).toEqual({ kind: "retry", code: "bad_response" });
    expect((await send(() => ({ status: 207, body: { accepted: 0, duplicates: 0, rejected: 2, failed: 0, errors: [] } }), 2)).out).toEqual({ kind: "retry", code: "unidentified_errors" });
  });
  test("status mapping: 401/403/404 hold, 422 invalid, 413 too large, 429/503/500 retry with Retry-After", async () => {
    expect((await send(() => ({ status: 401, body: { title: "x" } }))).out).toEqual({ kind: "hold", code: "auth_rejected" });
    expect((await send(() => ({ status: 403 }))).out).toEqual({ kind: "hold", code: "http_403" });
    expect((await send(() => ({ status: 404 }))).out).toEqual({ kind: "hold", code: "http_404" });
    expect((await send(() => ({ status: 422, body: {} }))).out).toEqual({ kind: "invalid", code: "schema" });
    expect((await send(() => ({ status: 413 }))).out).toEqual({ kind: "too_large" });
    expect((await send(() => ({ status: 429, headers: { "retry-after": "37" } }))).out).toEqual({ kind: "retry", code: "rate_limited", retryAfterMs: 37_000 });
    expect((await send(() => ({ status: 503, headers: { "retry-after": "5" } }))).out).toEqual({ kind: "retry", code: "http_503", retryAfterMs: 5_000 });
    expect((await send(() => ({ status: 500 }))).out).toEqual({ kind: "retry", code: "http_500", retryAfterMs: undefined });
  });
  test("a timeout is retryable, and a redirect is never followed (the key must not travel to another host)", async () => {
    expect((await send(() => ({ status: 201, delayMs: 2500, body: {} }), 1, { SOC_LITE_TIMEOUT_MS: "1000" })).out).toEqual({ kind: "retry", code: "timeout" });
    let hits = 0;
    const other = createServer((_req, res) => { hits++; res.end("{}"); });
    await new Promise<void>((r) => other.listen(0, "127.0.0.1", r));
    const port = (other.address() as { port: number }).port;
    const { out } = await send(() => ({ status: 302, headers: { location: `http://127.0.0.1:${port}/steal` } }));
    other.close();
    expect(out).toEqual({ kind: "retry", code: "network" });
    expect(hits, "the redirect target must never be contacted").toBe(0);
  });
  test("an unreachable receiver is a retryable network failure", async () => {
    env.SOC_LITE_URL = "http://127.0.0.1:1";
    expect(await sendBatch(socConfig(), [evt()])).toEqual({ kind: "retry", code: "network" });
  });
});

test.describe("outbox delivery", () => {
  test("queued events are delivered once, in one batch, with the key, then marked SENT", async () => {
    const mock = await startMock();
    env.SOC_LITE_URL = mock.url;
    const events = [evt(), evt(), evt()];
    for (const e of events) expect(await enqueue(e)).toBe("queued");
    const r = await flushOutbox({ force: true });
    expect(r).toMatchObject({ claimed: 3, sent: 3, retried: 0, dead: 0, held: false });
    expect(mock.seen).toHaveLength(1);
    expect(mock.seen[0].events.map((e) => e.fingerprint).sort()).toEqual(events.map((e) => e.fingerprint).sort());
    for (const e of events) {
      const row = await rowOf(e.fingerprint);
      expect(row.status).toBe("SENT");
      expect(row.sentAt).not.toBeNull();
    }
    expect((await flushOutbox({ force: true })).claimed, "nothing left to send").toBe(0);
    expect(mock.seen).toHaveLength(1);
    await mock.close();
  });

  test("partial acceptance: rejected events are quarantined, failed ones retried, accepted ones done", async () => {
    const mock = await startMock(() => ({ status: 207, body: { accepted: 1, duplicates: 0, rejected: 1, failed: 1, errors: [{ index: 1, errors: [{ loc: ["metadata"], msg: "x" }] }, { index: 2, errors: [{ loc: [], msg: "not stored (storage error); safe to retry" }] }] } }));
    env.SOC_LITE_URL = mock.url;
    const [a, b, c] = [evt(), evt(), evt()];
    for (const e of [a, b, c]) { await enqueue(e); await new Promise((r) => setTimeout(r, 5)); }
    await flushOutbox({ force: true });
    expect((await rowOf(a.fingerprint)).status).toBe("SENT");
    const dead = await rowOf(b.fingerprint);
    expect([dead.status, dead.lastError]).toEqual(["DEAD", "rejected:metadata"]);
    const retry = await rowOf(c.fingerprint);
    expect([retry.status, retry.attempts, retry.lastError]).toEqual(["PENDING", 1, "storage_error"]);
    expect(retry.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    await mock.close();
  });

  test("an outage keeps events, backs off, and the SAME fingerprints are re-sent later without duplicates being generated", async () => {
    let up = false;
    const mock = await startMock((s) => (up ? accept(s, 1) : { status: 503, headers: { "retry-after": "120" } }));
    env.SOC_LITE_URL = mock.url;
    const e = evt();
    await enqueue(e);
    const first = await flushOutbox({ force: true });
    expect(first).toMatchObject({ claimed: 1, sent: 0, retried: 1 });
    const waiting = await rowOf(e.fingerprint);
    expect([waiting.status, waiting.attempts, waiting.lastError]).toEqual(["PENDING", 1, "http_503"]);
    expect(waiting.nextAttemptAt.getTime(), "Retry-After is honoured").toBeGreaterThan(Date.now() + 100_000);
    const before = mock.seen.length;
    expect((await flushOutbox({ force: true })).claimed, "not due yet: no request is made").toBe(0);
    expect(mock.seen.length).toBe(before);
    up = true;
    await later(e.fingerprint);
    expect(await flushOutbox({ force: true })).toMatchObject({ sent: 1 });
    expect((await rowOf(e.fingerprint)).status).toBe("SENT");
    const prints = mock.seen.flatMap((s) => s.events.map((x) => x.fingerprint));
    expect(new Set(prints), "every attempt carried the identical fingerprint").toEqual(new Set([e.fingerprint]));
    expect(await testDb().securityEventOutbox.count({ where: { environment: "test" } }), "one row, no duplicate event created").toBe(1);
    await mock.close();
  });

  test("a rejected key is held for 15 minutes: no retry loop that would lock the sender's IP out", async () => {
    const mock = await startMock(() => ({ status: 401, body: { title: "Unauthorized" } }));
    env.SOC_LITE_URL = mock.url;
    const e = evt();
    await enqueue(e);
    const r = await flushOutbox({ force: true });
    expect(r).toMatchObject({ held: true, sent: 0 });
    const row = await rowOf(e.fingerprint);
    expect(row.lastError).toBe("auth_rejected");
    expect(row.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);
    for (let i = 0; i < 5; i++) await flushOutbox({ force: true });
    expect(mock.seen, "exactly one request despite repeated flushes").toHaveLength(1);
    await mock.close();
  });

  test("a network failure is retried a bounded number of times in-call, then persisted with backoff", async () => {
    env.SOC_LITE_URL = "http://127.0.0.1:1";
    const e = evt();
    await enqueue(e);
    const t0 = Date.now();
    const r = await flushOutbox({ force: true });
    expect(r).toMatchObject({ sent: 0, retried: 1 });
    expect(Date.now() - t0, "3 attempts with 0.5 s and 1 s waits (plus jitter)").toBeLessThan(8_000);
    const row = await rowOf(e.fingerprint);
    expect([row.status, row.lastError, row.attempts]).toEqual(["PENDING", "network", 1]);
  });

  test("concurrent flushers never claim the same event", async () => {
    for (let i = 0; i < 12; i++) await enqueue(evt());
    const [a, b, c] = await Promise.all([claim(100, "test"), claim(100, "test"), claim(100, "test")]);
    const ids = [...a, ...b, ...c].map((r) => r.id);
    expect(ids).toHaveLength(12);
    expect(new Set(ids).size).toBe(12);
  });

  test("claims are scoped to the process's own environment", async () => {
    await enqueue(evt());
    expect(await claim(100, "prod")).toEqual([]);
    expect(await claim(100, "test")).toHaveLength(1);
  });

  test("the outbox is bounded: low-severity events overflow first, higher severity is kept", async () => {
    env.SOC_OUTBOX_MAX_PENDING = "10";
    for (let i = 0; i < 10; i++) expect(await enqueue(evt())).toBe("queued");
    expect(await enqueue(evt()), "full: a new low-severity event is dropped").toBe("overflow");
    const high = buildSecurityEvent("admin_access_denied", { ctx });
    if (!high.ok) throw new Error("build");
    expect(await enqueue(high.event), "a medium event makes room").toBe("queued");
    expect(await testDb().securityEventOutbox.count({ where: { environment: "test", status: "DEAD", lastError: "overflow" } })).toBeGreaterThan(0);
    expect((await rowOf(high.event.fingerprint)).status).toBe("PENDING");
  });
});

test.describe("fail-open reporting", () => {
  test("not configured: nothing is stored and nothing breaks", async () => {
    delete env.SOC_LITE_URL; delete env.SOC_LITE_API_KEY;
    await reportSecurityEvent("login_failed", { ctx, userId: "usr_t" });
    await new Promise((r) => setTimeout(r, 300));
    expect(await testDb().securityEventOutbox.count({ where: { environment: "test" } })).toBe(0);
  });

  test("receiver down: reporting returns immediately, never throws, and the event waits in the outbox", async () => {
    env.SOC_LITE_URL = "http://127.0.0.1:1";
    const t0 = Date.now();
    await expect(reportSecurityEvent("login_failed", { ctx, userId: "usr_t" })).resolves.toBeUndefined();
    expect(Date.now() - t0, "the caller does not wait for storage or delivery").toBeLessThan(100);
    await expect.poll(() => testDb().securityEventOutbox.count({ where: { environment: "test", status: "PENDING" } }), { timeout: 15_000 }).toBe(1);
  });

  test("healthy receiver: an event reported in-process is delivered end to end through the real producer and outbox", async () => {
    const mock = await startMock();
    env.SOC_LITE_URL = mock.url;
    await reportSecurityEvent("login_failed", { ctx, attemptedEmail: "someone@example.org" });
    await expect.poll(() => mock.seen.length, { timeout: 15_000 }).toBe(1);
    const sent = mock.seen[0].events[0];
    expect(sent).toMatchObject({ category: "authentication", outcome: "failure", action: "login", source_app: "aporia-web", source_ip: "203.0.113.45" });
    expect(JSON.stringify(sent)).not.toContain("someone@example.org");
    await mock.close();
  });

  test("flood control: one action from one address is capped per minute", async () => {
    env.SOC_LITE_URL = "http://127.0.0.1:1";
    for (let i = 0; i < 50; i++) await reportSecurityEvent("login_failed", { ctx });
    await new Promise((r) => setTimeout(r, 1500));
    const n = await testDb().securityEventOutbox.count({ where: { environment: "test" } });
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(30);
  });
});

test.describe("secrets stay out of logs, health and the outbox", () => {
  test("no log line during failures contains the key, event content or the URL path; health shows only the host", async () => {
    const lines: string[] = [];
    const orig = { log: console.log, warn: console.warn, error: console.error };
    for (const k of ["log", "warn", "error"] as const) console[k] = (...a: unknown[]) => void lines.push(a.map(String).join(" "));
    try {
      for (const reply of [{ status: 401 }, { status: 500 }, { status: 207, body: { accepted: 0, duplicates: 0, rejected: 1, failed: 0, errors: [{ index: 0, errors: [{ loc: ["metadata"], msg: "x" }] }] } }, { status: 422, body: {} }]) {
        const mock = await startMock(() => reply);
        env.SOC_LITE_URL = `${mock.url}/private/prefix`;
        const e = evt();
        await enqueue(e);
        await flushOutbox({ force: true });
        await mock.close();
        await testDb().securityEventOutbox.deleteMany({ where: { environment: "test" } });
      }
      const health = JSON.stringify(await socHealth());
      const all = lines.join("\n");
      for (const needle of [KEY, "203.0.113.45", "usr_t", "private/prefix", "ingest/events", "login"]) {
        expect(all, `logs must not contain ${needle}`).not.toContain(needle);
        expect(health, `health must not contain ${needle}`).not.toContain(needle);
      }
      expect(all).toContain("soc.");
      expect(health).toContain("127.0.0.1");
    } finally { Object.assign(console, orig); }
  });

  test("outbox rows hold only the redacted wire payload: no key, no email", async () => {
    const e = evt({ attemptedEmail: "victim@example.org" });
    await enqueue(e);
    const row = await rowOf(e.fingerprint);
    const stored = JSON.stringify(row);
    expect(stored).not.toContain(KEY);
    expect(stored).not.toContain("victim@example.org");
    expect(row.payload).toEqual(e);
  });
});
