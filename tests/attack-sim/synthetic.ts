import { randomBytes } from "node:crypto";

/**
 * Clearly labelled synthetic events, used ONLY where a path cannot be driven through the real application
 * (delayed, out-of-order and duplicate delivery). They go through SOC-Lite's real ingestion and validation with
 * the throwaway stack's key. Every one says SYNTHETIC in its description and request id, and uses a handle that
 * APORIA could not have issued for a real account.
 */
export const syntheticHandle = () => `acct-${randomBytes(8).toString("hex")}`;

type Spec = { runId: string; n: number; action: string; handle: string; ip: string; agoMs: number; outcome?: string; category?: string; severity?: string; reason?: string };

export const syntheticEvent = (s: Spec) => ({
  timestamp: new Date(Date.now() - s.agoMs).toISOString(),
  category: s.category ?? "other",
  action: s.action,
  outcome: s.outcome ?? "failure",
  severity: s.severity ?? "low",
  description: `[SYNTHETIC ${s.runId}] simulated ${s.action}`,
  source_ip: s.ip,
  source_app: "aporia-web",
  metadata: { username: s.handle, request_id: `${s.runId}-syn-${s.n}`, environment: "test", ...(s.reason ? { reason: s.reason } : {}) },
  fingerprint: `aporia-web:test:${s.runId}:syn:${s.n}`,
});
