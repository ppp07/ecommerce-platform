import { socConfig } from "./config";
import { sendBatch, type SendOutcome } from "./client";
import { socEnvironment } from "../security-events";
import { socLog } from "./log";
import { socMetrics } from "./metrics";
import { claim, markDead, markSent, prune, reschedule, type Claimed } from "./outbox";

/**
 * Moves due events from the outbox to SOC-Lite. Safe to call from many places at once: a process-wide single-flight
 * guard avoids pointless parallel work, and the database claim (SKIP LOCKED) guarantees two instances never take the
 * same row. Re-delivery is harmless anyway, because SOC-Lite keeps one event per (key, fingerprint).
 *
 * Retry policy (the contract's section 6.3):
 *  - network error, timeout, 5xx: a few quick in-call retries, then exponential backoff 1 s to 60 s with up to 100 % jitter,
 *  - 429 / 503 with Retry-After: wait at least that long,
 *  - 401 and other credential or URL problems: hold 15 minutes (never a tight loop: SOC-Lite blocks an IP after 20 bad keys a minute),
 *  - a rejected event is quarantined (DEAD): resending cannot fix it,
 *  - after 24 h or 50 attempts an event is given up on.
 */
export const BATCH_SIZE = 100;
export const HOLD_MS = 15 * 60_000;
const MIN_INTERVAL_MS = 1_500;
const IN_CALL_ATTEMPTS = 3;
const IN_CALL_MAX_WAIT_MS = 5_000;

export type FlushResult = { skipped?: "not_configured" | "already_running"; claimed: number; sent: number; retried: number; dead: number; held: boolean };

let running: Promise<FlushResult> | null = null;
let rerun = false; // an event arrived while a flush was running: go round once more so it is not left waiting
let lastStart = 0;
let lastPrune = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const backoffMs = (attempts: number, rand = Math.random()) => Math.min(60_000, 1_000 * 2 ** Math.min(attempts, 16)) * (1 + rand);

async function sendWithRetries(events: Claimed[], fetchImpl?: typeof fetch): Promise<SendOutcome> {
  const cfg = socConfig();
  let outcome: SendOutcome = { kind: "retry", code: "network" };
  for (let attempt = 1; attempt <= IN_CALL_ATTEMPTS; attempt++) {
    outcome = await sendBatch(cfg, events.map((e) => e.payload), fetchImpl);
    if (outcome.kind !== "retry") return outcome;
    const wait = Math.max(outcome.retryAfterMs ?? 0, 500 * 2 ** (attempt - 1) * (1 + Math.random()));
    if (attempt === IN_CALL_ATTEMPTS || wait > IN_CALL_MAX_WAIT_MS) return outcome; // longer waits are persisted, not slept
    await sleep(wait);
  }
  return outcome;
}

async function deliver(rows: Claimed[], r: FlushResult, fetchImpl?: typeof fetch): Promise<boolean> {
  const outcome = await sendWithRetries(rows, fetchImpl);
  const ids = rows.map((x) => x.id);
  const maxAttempts = Math.max(...rows.map((x) => x.attempts));
  switch (outcome.kind) {
    case "ok": {
      await markSent(outcome.sent.map((i) => rows[i].id));
      for (const rej of outcome.rejected) await markDead([rows[rej.index].id], `rejected:${rej.code}`);
      const failedIds = outcome.failed.map((i) => rows[i].id);
      const { expired } = await reschedule(failedIds, backoffMs(maxAttempts), "storage_error");
      r.sent += outcome.sent.length;
      r.dead += outcome.rejected.length + expired;
      r.retried += failedIds.length - expired;
      socMetrics.lastSuccessAt = new Date().toISOString();
      if (outcome.rejected.length > 0) socLog("error", "events_rejected", { count: outcome.rejected.length, code: outcome.rejected[0].code });
      return outcome.failed.length === 0;
    }
    case "retry": {
      const { expired } = await reschedule(ids, Math.max(backoffMs(maxAttempts), outcome.retryAfterMs ?? 0), outcome.code);
      r.retried += ids.length - expired;
      r.dead += expired;
      socMetrics.lastFailureCode = outcome.code;
      socLog("warn", "delivery_retry", { code: outcome.code, count: ids.length });
      return false;
    }
    case "hold": {
      const { expired } = await reschedule(ids, HOLD_MS, outcome.code);
      r.held = true;
      r.retried += ids.length - expired;
      r.dead += expired;
      socMetrics.lastFailureCode = outcome.code;
      socLog("error", "delivery_held", { code: outcome.code, count: ids.length });
      return false;
    }
    case "invalid":
      await markDead(ids, `invalid:${outcome.code}`);
      r.dead += ids.length;
      socMetrics.lastFailureCode = "invalid";
      socLog("error", "batch_invalid", { code: outcome.code, count: ids.length });
      return true;
    case "too_large": {
      if (rows.length === 1) {
        await markDead(ids, "too_large");
        r.dead += 1;
        return true;
      }
      const mid = Math.ceil(rows.length / 2); // halve and send each part
      const first = await deliver(rows.slice(0, mid), r, fetchImpl);
      return first && (await deliver(rows.slice(mid), r, fetchImpl));
    }
  }
}

export async function flushOutbox(opts: { batches?: number; force?: boolean; fetchImpl?: typeof fetch } = {}): Promise<FlushResult> {
  const empty: FlushResult = { claimed: 0, sent: 0, retried: 0, dead: 0, held: false };
  if (!socConfig().enabled) return { ...empty, skipped: "not_configured" };
  if (running) {
    rerun = true;
    return { ...empty, skipped: "already_running" };
  }
  // Bursts are spaced out by WAITING (inside the caller's background task), never by dropping the request.
  const wait = opts.force ? 0 : MIN_INTERVAL_MS - (Date.now() - lastStart);
  if (wait > 0) await sleep(wait);
  if (running) {
    rerun = true;
    return { ...empty, skipped: "already_running" };
  }
  lastStart = Date.now();
  running = (async () => {
    const r = { ...empty };
    socMetrics.flushes += 1;
    let rounds = 0;
    do {
      rerun = false;
      for (let i = 0; i < (opts.batches ?? 3); i++) {
        const rows = await claim(BATCH_SIZE, socEnvironment());
        if (rows.length === 0) break;
        r.claimed += rows.length;
        if (!(await deliver(rows, r, opts.fetchImpl))) break; // do not hammer a struggling receiver
      }
    } while (rerun && ++rounds < 3);
    socMetrics.sent += r.sent;
    socMetrics.retried += r.retried;
    socMetrics.dead += r.dead;
    if (Date.now() - lastPrune > 5 * 60_000) {
      lastPrune = Date.now();
      await prune();
    }
    if (r.claimed > 0) socLog("info", "flush", { claimed: r.claimed, sent: r.sent, retried: r.retried, dead: r.dead, held: r.held });
    return r;
  })()
    .catch((e) => {
      socLog("error", "flush_failed", { code: (e as { code?: string })?.code ?? "unexpected" });
      return { ...empty };
    })
    .finally(() => {
      running = null;
    });
  return running;
}

/** Resolves when no flush is running (and none was re-queued). Used by tests and by graceful shutdown. */
export async function whenIdle(): Promise<void> {
  while (running) await running;
}
