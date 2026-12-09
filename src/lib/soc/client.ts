import type { SocEvent } from "../security-events";
import type { SocConfig } from "./config";

/**
 * One HTTPS request to SOC-Lite's ingestion endpoint, and a precise classification of what came back, following
 * the contract's response table (docs/SOC-LITE-INTEGRATION.md section 5). It never throws and never reports success
 * it did not see: a result is "ok" only if SOC-Lite's own counts account for every event in the batch.
 */
export type SendOutcome =
  | { kind: "ok"; sent: number[]; rejected: { index: number; code: string }[]; failed: number[] }
  | { kind: "retry"; code: string; retryAfterMs?: number }
  | { kind: "hold"; code: string } // credentials or URL wrong: do not hammer; an operator must act
  | { kind: "invalid"; code: string } // nothing in the batch was valid: retrying cannot help
  | { kind: "too_large" };

const MAX_BODY = 256 * 1024;
const RETRY_AFTER_CAP_MS = 3_600_000;

type Body = { accepted?: unknown; duplicates?: unknown; rejected?: unknown; failed?: unknown; errors?: unknown };
const num = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

function retryAfter(res: Response): number | undefined {
  const s = Number.parseInt(res.headers.get("retry-after") ?? "", 10);
  return Number.isFinite(s) && s >= 0 ? Math.min(s * 1000, RETRY_AFTER_CAP_MS) : undefined;
}

/** Location codes only, from an error entry: never the message text and never a submitted value. */
const codeOf = (entry: unknown): string => {
  const loc = (entry as { errors?: { loc?: unknown[] }[] } | undefined)?.errors?.[0]?.loc;
  const part = Array.isArray(loc) && loc.length > 0 ? String(loc[0]) : "event";
  return part.replace(/[^A-Za-z0-9_]/g, "").slice(0, 24) || "event";
};

export async function sendBatch(cfg: SocConfig, events: SocEvent[], fetchImpl: typeof fetch = fetch): Promise<SendOutcome> {
  if (!cfg.enabled || !cfg.endpoint || !cfg.apiKey) return { kind: "hold", code: "not_configured" };
  let res: Response;
  try {
    res = await fetchImpl(cfg.endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": cfg.apiKey, "user-agent": "aporia-soc-reporter/1", accept: "application/json" },
      body: JSON.stringify({ events }),
      signal: AbortSignal.timeout(cfg.timeoutMs),
      redirect: "error", // a redirect would forward the key to another host; treat it as a failure instead
      cache: "no-store",
    });
  } catch (e) {
    const name = (e as { name?: string })?.name;
    return { kind: "retry", code: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network" };
  }

  const s = res.status;
  if (s === 401) return { kind: "hold", code: "auth_rejected" };
  if (s === 403 || s === 404 || s === 405 || s === 400) return { kind: "hold", code: `http_${s}` };
  if (s === 413) return { kind: "too_large" };
  if (s === 429) return { kind: "retry", code: "rate_limited", retryAfterMs: retryAfter(res) ?? 60_000 };
  if (s === 422) return { kind: "invalid", code: "schema" };
  if (s >= 500) return { kind: "retry", code: `http_${s}`, retryAfterMs: retryAfter(res) };
  if (s !== 201 && s !== 207) return { kind: "hold", code: `http_${s}` };

  let body: Body;
  try {
    const text = await res.text();
    if (text.length > MAX_BODY) return { kind: "retry", code: "bad_response" };
    body = JSON.parse(text) as Body;
  } catch {
    return { kind: "retry", code: "bad_response" };
  }
  const accepted = num(body.accepted), duplicates = num(body.duplicates), rejectedN = num(body.rejected), failedN = num(body.failed ?? 0);
  if (accepted === null || duplicates === null || rejectedN === null || failedN === null || accepted + duplicates + rejectedN + failedN !== events.length) {
    return { kind: "retry", code: "bad_response" }; // the receiver's counts do not account for our events: claim nothing
  }
  const errors = Array.isArray(body.errors) ? (body.errors as { index?: unknown }[]) : [];
  const rejected: { index: number; code: string }[] = [];
  const failed: number[] = [];
  for (const entry of errors) {
    const index = num(entry?.index);
    if (index === null || index >= events.length) continue;
    const retryable = (entry as { errors?: { msg?: unknown }[] }).errors?.some((e) => typeof e.msg === "string" && /safe to retry/i.test(e.msg));
    if (retryable) failed.push(index);
    else rejected.push({ index, code: codeOf(entry) });
  }
  if (rejected.length + failed.length !== rejectedN + failedN) {
    // The error list does not identify every refused event: keep the whole batch (re-sending is safe, SOC-Lite de-duplicates).
    return { kind: "retry", code: "unidentified_errors" };
  }
  const refused = new Set([...rejected.map((r) => r.index), ...failed]);
  return { kind: "ok", sent: events.map((_, i) => i).filter((i) => !refused.has(i)), rejected, failed };
}
