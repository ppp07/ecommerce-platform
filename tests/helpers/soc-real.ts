import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { expect, type Browser } from "@playwright/test";

import { newContext } from "./auth";
import { randomIp } from "./db";

/**
 * Helpers for tests that talk to a REAL, isolated SOC-Lite (docs/SOC-LITE-LOCAL.md and docs/DAY-24-DETECTION-VALIDATION.md).
 * Secrets are read from files named by environment variables; nothing here ever prints them.
 */
const E = process.env;
export const SOC = E.SOC_E2E_URL ?? "http://127.0.0.1:18090";
export const readSecret = (name: string) => readFileSync(E[name] ?? "", "utf8").trim();
export const compose = (...args: string[]) =>
  execFileSync("docker", ["compose", "-p", E.SOC_E2E_PROJECT ?? "", "--env-file", E.SOC_E2E_ENV_FILE ?? "", ...args], { cwd: E.SOC_E2E_DIR, stdio: "pipe", encoding: "utf8" });

export type SocEvent = { id: string; category: string; action: string; outcome: string; severity: string; source_ip: string; source_app: string; metadata: Record<string, unknown> };
export type SocAlert = { id: string; rule_key: string; severity: string; count: number; title: string; description: string; severity_reason: string; evidence_event_ids: string[]; created_at: string; entities: { ips: string[]; users: string[] } };
type Json = Record<string, unknown>;

export const api = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await fetch(`${SOC}/api/v1${path}`, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Json };
};

export class Soc {
  token = "";
  async login() {
    const r = await api("POST", "/auth/login", { username: E.SOC_E2E_ADMIN_USER ?? "e2eadmin", password: readSecret("SOC_E2E_ADMIN_FILE") });
    expect(r.status).toBe(200);
    this.token = String(r.json.access_token);
  }
  admin = (method: string, path: string, body?: unknown) => api(method, path, body, { authorization: `Bearer ${this.token}` });
  async events(q: Record<string, string>) {
    const r = await this.admin("GET", `/events?${new URLSearchParams({ limit: "200", ...q })}`);
    expect(r.status).toBe(200);
    return r.json.items as SocEvent[];
  }
  waitForEvents = (q: Record<string, string>, n: number, timeout = 60_000) => expect.poll(async () => (await this.events(q)).length, { timeout, message: JSON.stringify(q) }).toBeGreaterThanOrEqual(n);
  async detect() {
    const r = await this.admin("POST", "/detection/run");
    expect(r.status).toBe(200);
    expect(r.json.rule_errors).toBe(0);
    expect(r.json.detection_errors).toBe(0);
    return r.json;
  }
  async alerts() {
    const r = await this.admin("GET", "/alerts?limit=200");
    expect(r.status).toBe(200);
    return r.json.items as SocAlert[];
  }
  /** Alerts that involve this address or account handle. */
  async alertsFor(who: { ip?: string; handle?: string }) {
    return (await this.alerts()).filter((a) => (who.ip && a.entities.ips.includes(who.ip)) || (who.handle && a.entities.users.includes(who.handle)));
  }
  /** Direct ingest with the throwaway stack's key: only for CLEARLY LABELLED synthetic events (tests/attack-sim/synthetic.ts). */
  async send(events: Json[]) {
    return api("POST", "/ingest/events", { events }, { "x-api-key": readSecret("SOC_E2E_KEY_FILE") });
  }
  correlate = () => this.admin("POST", "/incidents/correlate");
  async incidents() {
    const r = await this.admin("GET", "/incidents?limit=200");
    expect(r.status).toBe(200);
    return r.json.items as { id: string; alert_count: number; severity?: string; entities: { users: string[]; ips: string[] } }[];
  }
  async sourceStats() {
    const r = await this.admin("GET", "/sources");
    const src = (r.json.items as { name: string; stats?: Record<string, number> }[]).find((x) => x.name === "aporia-test");
    return src?.stats ?? {};
  }
  async handleOf(ip: string, action: string) {
    const [e] = await this.events({ source_ip: ip, action });
    return String(e.metadata.username);
  }
}

export const ipContext = async (browser: Browser) => {
  const ip = randomIp();
  return { ip, ctx: await newContext(browser, { "x-forwarded-for": ip }) };
};
