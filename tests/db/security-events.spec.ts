import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { EVENT_CATALOG, EVENT_KINDS, buildSecurityEvent, clientIpFrom, contextFromHeaders, accountHandle, type BuildResult, type EventKind } from "../../src/lib/security-events";

/** Pure unit tests of the producer: no network, no database. */

const env = process.env as Record<string, string | undefined>;
const ctx = { ip: "203.0.113.45", userAgent: "Mozilla/5.0 test", requestId: "req-1", method: "POST", path: "/api/auth/sign-in/email", statusCode: 401 };
const must = (r: BuildResult) => {
  if (!r.ok) throw new Error(`build failed: ${r.reason} ${r.detail ?? ""}`);
  return r;
};

/** SOC-Lite's ingestion rules, restated independently from its contract (section 3.1 and 8). */
function socAccepts(e: Record<string, unknown>): string[] {
  const problems: string[] = [];
  const allowedTop = ["timestamp", "category", "action", "outcome", "severity", "description", "source_ip", "source_app", "metadata", "fingerprint", "destination_ip", "raw"];
  for (const k of Object.keys(e)) if (!allowedTop.includes(k)) problems.push(`unknown field ${k}`);
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(String(e.timestamp))) problems.push("timestamp without timezone");
  const t = Date.parse(String(e.timestamp));
  if (!(t > Date.UTC(2000, 0, 1)) || t > Date.now() + 5 * 60_000) problems.push("timestamp range");
  if (!["authentication", "network", "web", "process", "file", "system", "other"].includes(String(e.category))) problems.push("category");
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(String(e.action))) problems.push("action");
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(String(e.source_app))) problems.push("source_app");
  if (!["success", "failure", "unknown"].includes(String(e.outcome))) problems.push("outcome");
  if (!["info", "low", "medium", "high", "critical"].includes(String(e.severity))) problems.push("severity");
  if (typeof e.description !== "string" || e.description.length < 1 || e.description.length > 1000) problems.push("description");
  if (!/^[0-9a-f.:]+$/i.test(String(e.source_ip))) problems.push("source_ip");
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(String(e.fingerprint))) problems.push("fingerprint");
  const walk = (v: unknown, depth: number, count: { n: number }) => {
    if (v && typeof v === "object") {
      if (depth >= 3) problems.push("metadata depth");
      const entries = Array.isArray(v) ? v.map((x, i) => [String(i), x] as const) : Object.entries(v);
      count.n += entries.length;
      for (const [k, x] of entries) {
        if (!Array.isArray(v) && (k.startsWith("$") || k.includes("."))) problems.push(`metadata key ${k}`);
        walk(x, depth + 1, count);
      }
    } else if (typeof v === "string" && v.length > 1024) problems.push("metadata string");
  };
  const count = { n: 0 };
  walk(e.metadata, 0, count);
  if (count.n > 50) problems.push("metadata entries");
  return problems;
}

test("every event kind produces an event SOC-Lite's schema accepts, with the catalogued classification", () => {
  expect(EVENT_KINDS.length).toBe(Object.keys(EVENT_CATALOG).length);
  for (const kind of EVENT_KINDS) {
    const r = must(buildSecurityEvent(kind, { ctx, userId: "usr_abc123", reason: "bad_input" }));
    expect(socAccepts(r.event), kind).toEqual([]);
    const def = EVENT_CATALOG[kind];
    expect([r.event.category, r.event.outcome, r.event.action, r.event.source_app, r.event.description]).toEqual([def.category, def.outcome, def.action, def.sourceApp, def.description]);
    expect(r.event.source_app).toMatch(/^aporia-(web|admin)$/);
    expect(r.event.timestamp).toMatch(/Z$/);
    expect(r.event.metadata.environment).toBeTruthy();
  }
});

test("classification follows SOC-Lite's detection rules: failed logins count, registration and resets do not look like logins, denials are recognisable", () => {
  const c = (k: EventKind) => EVENT_CATALOG[k];
  expect([c("login_failed").category, c("login_failed").outcome]).toEqual(["authentication", "failure"]);
  expect([c("login_succeeded").category, c("login_succeeded").outcome]).toEqual(["authentication", "success"]);
  for (const k of ["account_registered", "email_verified", "password_reset_completed"] as const) expect(c(k).category, k).not.toBe("authentication");
  expect(c("password_reset_requested").outcome).toBe("unknown");
  for (const k of ["admin_access_denied", "admin_action_denied", "customer_resource_access_denied"] as const) {
    expect(c(k).category).not.toBe("authentication");
    expect(c(k).outcome).toBe("failure");
    expect(c(k).action).toMatch(/denied/);
  }
  for (const k of EVENT_KINDS) if (c(k).action !== "login") expect(c(k).action, "only real logins use the login action").not.toMatch(/logout|login/);
  expect(EVENT_CATALOG.login_failed.action).not.toMatch(/logout|logoff|signout|sign-out|log-out/);
});

test("fingerprints are unique, stable-shaped and carry service and environment", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 2000; i++) {
    const r = must(buildSecurityEvent("login_failed", { ctx }));
    expect(r.fingerprint).toBe(r.event.fingerprint);
    expect(r.fingerprint).toMatch(/^aporia-web:[a-z0-9._-]+:[0-9a-f-]{36}$/);
    expect(r.fingerprint.length).toBeLessThanOrEqual(128);
    seen.add(r.fingerprint);
  }
  expect(seen.size).toBe(2000);
});

test("timestamps are UTC ISO-8601 of the event time, never in the future", () => {
  const at = new Date("2026-12-01T12:15:00+02:00");
  expect(must(buildSecurityEvent("login_failed", { ctx, at })).event.timestamp).toBe("2026-12-01T10:15:00.000Z");
  const now = must(buildSecurityEvent("login_failed", { ctx })).event.timestamp;
  expect(Date.parse(now)).toBeLessThanOrEqual(Date.now());
  expect(must(buildSecurityEvent("login_failed", { ctx, at: new Date("nonsense") })).event.timestamp).toMatch(/Z$/);
});

test("sensitive material never appears in an event, however it is supplied", () => {
  env.SOC_LITE_API_KEY = "soc_live_0123456789abcdefghijklmnop";
  try {
    const token = "A".repeat(43); // shaped like a verification token
    const cookie = "aporia.session_token=jYedG6ll5byIcjxDCVK3vdZoQDCZRzGT.mzIYzmO%2B1v4UxerdW3XK";
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJl";
    const hostile = {
      password: "hunter2-hunter2", token, cookie, authorization: "Bearer abc.def.ghi", email: "victim@example.org", card: "4242 4242 4242 4242",
      order_ref: token, // an allowed key carrying a token-shaped value is still scrubbed
      sku: jwt, currency: "soc_live_0123456789abcdefghijklmnop", from_status: "contact me at victim@example.org", to_status: `x${"y".repeat(500)}`,
    };
    const r = must(buildSecurityEvent("order_transition_rejected", { ctx: { ...ctx, userAgent: cookie, requestId: "req-2" }, userId: "usr_1", meta: hostile }));
    const json = JSON.stringify(r.event);
    for (const secret of [token, cookie, jwt, "hunter2", "victim@example.org", "4242", "Bearer", "soc_live_0123456789abcdefghijklmnop", "session_token"]) expect(json, secret).not.toContain(secret);
    expect(r.redactions).toBeGreaterThan(0);
    for (const key of ["password", "token", "cookie", "authorization", "email", "card"]) expect(r.event.metadata, key).not.toHaveProperty(key);
    expect(r.droppedKeys).toEqual(expect.arrayContaining(["password", "token", "cookie", "authorization", "email", "card"]));
    expect(String(r.event.metadata.to_status).length).toBeLessThanOrEqual(200);
  } finally { delete env.SOC_LITE_API_KEY; }
});

test("the account handle is never an email address; accounts get a keyed, stable, case-insensitive handle", () => {
  const a = must(buildSecurityEvent("login_failed", { ctx, attemptedEmail: "Victim@Example.org" }));
  const b = must(buildSecurityEvent("login_failed", { ctx, attemptedEmail: "victim@example.org" }));
  const c = must(buildSecurityEvent("login_failed", { ctx, attemptedEmail: "other@example.org" }));
  expect(a.event.metadata.username).toMatch(/^acct-[0-9a-f]{16}$/);
  expect(a.event.metadata.username).toBe(b.event.metadata.username);
  expect(a.event.metadata.username).not.toBe(c.event.metadata.username);
  expect(JSON.stringify(a.event)).not.toMatch(/victim|example\.org/i);
  const known = must(buildSecurityEvent("login_succeeded", { ctx, userId: "u_1", attemptedEmail: "VICTIM@example.org" }));
  expect(known.event.metadata.username, "success and failure for one account share a handle").toBe(a.event.metadata.username);
  const odd = must(buildSecurityEvent("login_failed", { ctx, userId: "someone@example.org" }));
  expect(String(odd.event.metadata.username)).not.toContain("@");
  // The handle depends on a secret: a different key gives a different handle (not reversible by dictionary alone).
  const before = accountHandle("x@example.org");
  env.SOC_PSEUDONYM_SECRET = "another-secret-value";
  try { expect(accountHandle("x@example.org")).not.toBe(before); } finally { delete env.SOC_PSEUDONYM_SECRET; }
});

test("descriptions are fixed text: hostile user input cannot reach them or any non-allow-listed field", () => {
  const evil = "<script>alert(1)</script>\n\u001b[31m forged log line";
  const r = must(buildSecurityEvent("account_registered", { ctx: { ...ctx, userAgent: evil }, userId: "usr_1", meta: { email_domain: evil, marketing_opt_in: true, name: evil } }));
  expect(r.event.description).toBe(EVENT_CATALOG.account_registered.description);
  expect(JSON.stringify(r.event)).not.toMatch(/\u001b|\n/);
  expect(r.event.metadata).not.toHaveProperty("name");
});

test("request context: only a valid forwarded IP is used, paths are templates without query strings", () => {
  const h = (o: Record<string, string>) => new Headers(o);
  expect(clientIpFrom(h({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
  expect(clientIpFrom(h({ "x-forwarded-for": "not-an-ip, 10.0.0.1", "x-real-ip": "198.51.100.7" }))).toBe("198.51.100.7");
  expect(clientIpFrom(h({ "x-forwarded-for": "2001:db8::1" }))).toBe("2001:db8::1");
  expect(clientIpFrom(h({ "x-forwarded-for": "'; DROP TABLE" }))).toBeNull();
  expect(clientIpFrom(h({}))).toBeNull();
  expect(contextFromHeaders(h({ "x-request-id": "bad id with spaces" })).requestId).toBeUndefined();

  const q = must(buildSecurityEvent("admin_access_denied", { ctx: { ...ctx, path: "/admin/products/{id}?token=SECRET#frag", method: "get" } }));
  expect(q.event.metadata.path).toBe("/admin/products/{id}");
  expect(q.event.metadata.method).toBe("GET");
  const bad = must(buildSecurityEvent("admin_access_denied", { ctx: { ...ctx, path: "/a b/../<x>", method: "BREW" } }));
  expect(bad.event.metadata).not.toHaveProperty("path");
  expect(bad.event.metadata).not.toHaveProperty("method");
});

test("no client IP: dropped in production (no invented address), loopback in development", () => {
  const saved = env.NODE_ENV;
  try {
    env.NODE_ENV = "production";
    expect(buildSecurityEvent("login_failed", { ctx: { ip: null } })).toEqual({ ok: false, reason: "no_client_ip" });
    expect(buildSecurityEvent("login_failed", { ctx: { ip: "not-an-ip" } })).toEqual({ ok: false, reason: "no_client_ip" });
    env.NODE_ENV = "development";
    const dev = must(buildSecurityEvent("login_failed", { ctx: { ip: null } }));
    expect(dev.event.source_ip).toBe("127.0.0.1");
    expect(dev.event.metadata.origin).toBe("internal");
  } finally { if (saved === undefined) delete env.NODE_ENV; else env.NODE_ENV = saved; }
});

test("severity can only be raised where the catalogue allows it; reasons must be machine codes", () => {
  expect(must(buildSecurityEvent("admin_action", { ctx, severity: "medium" })).event.severity).toBe("medium");
  expect(must(buildSecurityEvent("admin_action", { ctx, severity: "critical" })).event.severity).toBe("info");
  expect(must(buildSecurityEvent("login_failed", { ctx, severity: "critical" })).event.severity).toBe("low");
  expect(must(buildSecurityEvent("login_failed", { ctx, reason: "bad_password" })).event.metadata.reason).toBe("bad_password");
  expect(must(buildSecurityEvent("login_failed", { ctx, reason: "Free text with spaces!" })).event.metadata).not.toHaveProperty("reason");
});

test("browser code can never hold or import the producer or the SOC credentials", () => {
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(name)) {
        const src = readFileSync(full, "utf8");
        const client = /^\s*["']use client["']/.test(src);
        if (client && /security-events|lib\/soc|SOC_LITE/.test(src)) offenders.push(full);
        if (/NEXT_PUBLIC_SOC/.test(src)) offenders.push(`${full} (public env)`);
      }
    }
  };
  walk(join(process.cwd(), "src"));
  expect(offenders).toEqual([]);
});
