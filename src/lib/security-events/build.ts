import { randomUUID } from "node:crypto";
import { isIP } from "node:net";

import { z } from "zod";

import { EVENT_CATALOG, type EventKind, type MetaType, type Severity } from "./catalog";
import type { RequestContext } from "./context";
import { scrubText } from "./redact";
import { accountHandle, sessionRef } from "./pseudonym";

/**
 * Builds ONE normalized security event. Pure: no network, no database, no logging, no clock besides `new Date()`.
 * Transmission lives elsewhere (src/lib/soc), so generation and delivery can change independently.
 *
 * The result matches SOC-Lite's ingestion schema exactly (docs/SOC-LITE-INTEGRATION.md). It is checked against a
 * schema that mirrors SOC-Lite's own rules before it is returned, so a malformed event is caught here, in APORIA,
 * instead of being rejected later by the receiver.
 */
export type SocEvent = {
  timestamp: string;
  category: string;
  action: string;
  outcome: string;
  severity: Severity;
  description: string;
  source_ip: string;
  source_app: string;
  metadata: Record<string, string | number | boolean | string[]>;
  fingerprint: string;
};

export type BuildInput = {
  ctx: RequestContext;
  /** Internal account id (preferred). It is used as the pseudonymous handle. */
  userId?: string;
  /** An attempted login identifier with no account behind it. Used ONLY to derive a keyed handle; never sent. */
  attemptedEmail?: string;
  /** The session ROW id (not the cookie). Becomes a keyed `session_ref`. */
  sessionId?: string;
  /** Machine-readable reason code (letters, digits, underscore). */
  reason?: string;
  severity?: Severity;
  /** Event-specific context. Keys outside the event's allow-list are dropped. */
  meta?: Record<string, unknown>;
  /** When it happened. Defaults to now. */
  at?: Date;
};

export type BuildResult =
  | { ok: true; event: SocEvent; fingerprint: string; redactions: number; droppedKeys: string[] }
  | { ok: false; reason: "no_client_ip" | "invalid_event"; detail?: string };

export const socEnvironment = (): string => {
  const raw = process.env.SOC_LITE_ENV || process.env.VERCEL_ENV || (process.env.NODE_ENV === "production" ? "prod" : "dev");
  const v = raw.toLowerCase().replace(/[^a-z0-9._-]/g, "");
  return v === "production" ? "prod" : v === "preview" ? "staging" : v === "development" ? "dev" : v || "dev";
};

const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const REASON = /^[a-z0-9_]{1,40}$/;
const TEMPLATE = /^\/[A-Za-z0-9/_\-.{}[\]]{0,198}$/;

/** What SOC-Lite will check (backend/app/modules/events/schemas.py), restated so mistakes surface here. */
const wire = z
  .object({
    timestamp: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/),
    category: z.enum(["authentication", "network", "web", "process", "file", "system", "other"]),
    action: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/),
    outcome: z.enum(["success", "failure", "unknown"]),
    severity: z.enum(["info", "low", "medium", "high", "critical"]),
    description: z.string().min(1).max(1000),
    source_ip: z.string().max(45).refine((v) => isIP(v) !== 0),
    source_app: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/),
    metadata: z.record(z.string().min(1).max(64).regex(/^[^$.][^.]*$/), z.union([z.string().max(1024), z.number().finite(), z.boolean(), z.array(z.string().max(1024)).max(10)])),
    fingerprint: z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/),
  })
  .strict()
  .refine((e) => Object.keys(e.metadata).length <= 50);

function coerce(type: MetaType, value: unknown, extra: readonly string[]): { ok: true; value: string | number | boolean | string[]; redacted: boolean } | { ok: false } {
  switch (type) {
    case "s": {
      if (typeof value !== "string") return { ok: false };
      const s = scrubText(value, extra);
      return s.value ? { ok: true, value: s.value, redacted: s.redacted } : { ok: false };
    }
    case "n":
      return typeof value === "number" && Number.isFinite(value) ? { ok: true, value, redacted: false } : { ok: false };
    case "b":
      return typeof value === "boolean" ? { ok: true, value, redacted: false } : { ok: false };
    case "l": {
      if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) return { ok: false };
      const scrubbed = value.slice(0, 10).map((v) => scrubText(v, extra));
      return { ok: true, value: scrubbed.map((s) => s.value), redacted: scrubbed.some((s) => s.redacted) };
    }
  }
}

export function buildSecurityEvent(kind: EventKind, input: BuildInput): BuildResult {
  const def = EVENT_CATALOG[kind];
  if (!def) return { ok: false, reason: "invalid_event", detail: "unknown kind" };

  // source_ip is mandatory and keys every IP-based detection. No placeholder is ever invented in production.
  let ip = input.ctx.ip && isIP(input.ctx.ip) ? input.ctx.ip : null;
  let origin: string | undefined;
  if (!ip) {
    if (process.env.NODE_ENV === "production") return { ok: false, reason: "no_client_ip" };
    ip = "127.0.0.1"; // local development without a proxy
    origin = "internal";
  }

  const extraSecrets = [process.env.SOC_LITE_API_KEY ?? "", process.env.BETTER_AUTH_SECRET ?? "", process.env.RESEND_API_KEY ?? ""];
  let redactions = 0;
  const droppedKeys: string[] = [];
  const metadata: SocEvent["metadata"] = { environment: socEnvironment() };
  const put = (key: string, type: MetaType, value: unknown) => {
    if (value === undefined || value === null) return;
    const c = coerce(type, value, extraSecrets);
    if (!c.ok) return void droppedKeys.push(key);
    if (c.redacted) redactions += 1;
    metadata[key] = c.value;
  };

  // Account handle: an internal id, or a keyed hash. Never an email address.
  // The email (attempted or the account's own) always wins so every event for one account shares one handle.
  if (input.attemptedEmail) metadata.username = accountHandle(input.attemptedEmail);
  else if (input.userId) put("username", "s", input.userId.includes("@") ? accountHandle(input.userId) : input.userId);
  if (input.sessionId) metadata.session_ref = sessionRef(input.sessionId);

  const ctx = input.ctx;
  put("request_id", "s", ctx.requestId);
  put("user_agent", "s", ctx.userAgent);
  if (ctx.method && METHODS.has(ctx.method.toUpperCase())) metadata.method = ctx.method.toUpperCase();
  if (ctx.path) {
    const path = ctx.path.split(/[?#]/)[0];
    if (TEMPLATE.test(path)) metadata.path = path;
    else droppedKeys.push("path");
  }
  if (typeof ctx.statusCode === "number" && Number.isInteger(ctx.statusCode) && ctx.statusCode >= 100 && ctx.statusCode <= 599) metadata.status_code = ctx.statusCode;
  if (input.reason) {
    if (REASON.test(input.reason)) metadata.reason = input.reason;
    else droppedKeys.push("reason");
  }
  if (origin) metadata.origin = origin;

  // Event-specific context: ONLY keys on this event's allow-list survive.
  for (const [key, value] of Object.entries(input.meta ?? {})) {
    const type = def.meta[key];
    if (type) put(key, type, value);
    else droppedKeys.push(key);
  }

  const severity = input.severity && (input.severity === def.severity || def.raiseTo?.includes(input.severity)) ? input.severity : def.severity;
  const at = input.at ?? new Date();
  const timestamp = Number.isNaN(at.getTime()) ? new Date().toISOString() : at.toISOString();
  const fingerprint = `${def.sourceApp}:${metadata.environment}:${randomUUID()}`;

  const event: SocEvent = {
    timestamp,
    category: def.category,
    action: def.action,
    outcome: def.outcome,
    severity,
    description: def.description,
    source_ip: ip,
    source_app: def.sourceApp,
    metadata,
    fingerprint,
  };
  const checked = wire.safeParse(event);
  if (!checked.success) return { ok: false, reason: "invalid_event", detail: checked.error.issues.map((i) => i.path.join(".")).join(",") };
  return { ok: true, event, fingerprint, redactions, droppedKeys };
}
