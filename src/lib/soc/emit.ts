import { after } from "next/server";
import { headers } from "next/headers";

import { buildSecurityEvent, contextFromHeaders, type BuildInput, type EventKind, type RequestContext } from "../security-events";
import { socConfig } from "./config";
import { flushOutbox } from "./flush";
import { socLog } from "./log";
import { socMetrics } from "./metrics";
import { enqueue } from "./outbox";

/**
 * The single entry point application code uses to report a security event.
 *
 *  - FAIL OPEN: never throws, never waits for SOC-Lite and never waits for the database. The event is built and
 *    checked synchronously (microseconds); storing and sending happen after the response, in `after()`.
 *  - Not configured: does nothing (no outbox growth, no work).
 *  - Flood control: an attacker repeating one action from one address cannot turn APORIA into an event cannon.
 */
const THROTTLE_PER_KEY = 30; // events per (action, client IP) per minute
const THROTTLE_GLOBAL = 600; // events per process per minute (SOC-Lite's own limit is 600/min per key)
const WINDOW_MS = 60_000;
const windows = new Map<string, { start: number; n: number }>();

function allow(key: string, limit: number, now = Date.now()): boolean {
  let w = windows.get(key);
  if (!w || now - w.start >= WINDOW_MS) {
    if (windows.size > 5_000) windows.clear(); // bounded memory
    w = { start: now, n: 0 };
    windows.set(key, w);
  }
  w.n += 1;
  return w.n <= limit;
}

/** Request context for an event. Read BEFORE scheduling background work: request data is only available while the request is live. */
export async function requestContext(extra: Pick<RequestContext, "method" | "path" | "statusCode"> = {}): Promise<RequestContext> {
  try {
    return contextFromHeaders(await headers(), extra);
  } catch {
    return { ip: null, ...extra }; // outside a request (script, test)
  }
}

function scheduleBackground(task: () => Promise<void>) {
  const guarded = () => task().catch((e) => {
    socMetrics.enqueueErrors += 1;
    socLog("error", "enqueue_failed", { code: (e as { code?: string })?.code ?? "unexpected" });
  });
  try {
    after(guarded); // keeps the serverless function alive until the work is done
  } catch {
    void guarded(); // not inside a request (scripts, tests)
  }
}

export type ReportInput = Omit<BuildInput, "ctx"> & { ctx?: RequestContext };

export async function reportSecurityEvent(kind: EventKind, input: ReportInput = {}): Promise<void> {
  try {
    if (!socConfig().enabled) {
      socMetrics.skippedNotConfigured += 1;
      return;
    }
    const ctx = input.ctx ?? (await requestContext());
    socMetrics.generated += 1;
    const built = buildSecurityEvent(kind, { ...input, ctx });
    if (!built.ok) {
      if (built.reason === "no_client_ip") socMetrics.droppedNoIp += 1;
      else socMetrics.droppedInvalid += 1;
      socLog("warn", "event_dropped", { reason: built.reason, kind });
      return;
    }
    const { event } = built;
    if (!allow(`${event.action}|${event.source_ip}`, THROTTLE_PER_KEY) || !allow("*", THROTTLE_GLOBAL)) {
      socMetrics.throttled += 1;
      return;
    }
    scheduleBackground(async () => {
      const result = await enqueue(event);
      if (result === "overflow") {
        socMetrics.droppedOverflow += 1;
        return;
      }
      socMetrics.enqueued += 1;
      await flushOutbox();
    });
  } catch (e) {
    socMetrics.enqueueErrors += 1;
    socLog("error", "report_failed", { code: (e as { code?: string })?.code ?? "unexpected" });
  }
}

/** Exposed for tests: resets the flood-control windows. */
export const resetThrottle = () => windows.clear();
