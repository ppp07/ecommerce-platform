import { NextResponse } from "next/server";

import { clientIpFrom } from "@/lib/security-events";
import { MAX_REPORT_BYTES, createLimiter, createLogGate, parseReports, readCapped } from "@/lib/security/csp-report";

export const dynamic = "force-dynamic";

/**
 * Receives Content-Security-Policy violation reports (Day 41). Public by necessity (browsers send them without
 * credentials), so it is defensive about everything: POST only, 8 KB body cap read incrementally, content-type allow-list,
 * per-client and global rate limits (in memory, per instance), strict parsing, redaction (src/lib/security/csp-report.ts),
 * one structured log line per distinct report per minute. It stores nothing, calls nothing, answers 204, and never reads
 * cookies or echoes the body. Reports are diagnostics for the operator, not security events.
 */
const perClient = createLimiter({ windowMs: 60_000, max: 20 });
const everyone = createLimiter({ windowMs: 60_000, max: 300, maxKeys: 1 });
const gate = createLogGate({ windowMs: 60_000, maxDistinct: 25 });

const headers = { "cache-control": "no-store" };
const reply = (status: number, extra: Record<string, string> = {}) => new NextResponse(null, { status, headers: { ...headers, ...extra } });

export async function POST(req: Request) {
  const now = Date.now();
  const client = clientIpFrom(req.headers) ?? "unknown";
  if (!everyone.allow("all", now) || !perClient.allow(client, now)) return reply(429, { "retry-after": "60" });

  const body = await readCapped(req, MAX_REPORT_BYTES);
  if (body === null) return reply(413);
  const parsed = parseReports(req.headers.get("content-type"), body);
  if (!parsed.ok) return reply(parsed.status);

  for (const r of parsed.reports) {
    const verdict = gate.check(`${r.directive}|${r.blocked}|${r.page}|${r.source}|${r.line}`, now);
    if (!verdict.log) continue;
    console.warn(JSON.stringify({ ts: new Date(now).toISOString(), level: "warn", msg: "csp.violation", ...r, ...(verdict.suppressed ? { suppressed: verdict.suppressed } : {}) }));
  }
  return reply(204);
}
