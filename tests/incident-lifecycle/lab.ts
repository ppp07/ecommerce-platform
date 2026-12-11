import { randomBytes } from "node:crypto";

import { expect } from "@playwright/test";

import { api, compose, Soc, type SocAlert } from "../helpers/soc-real";

/**
 * Day 26 client for the isolated SOC-Lite: real users in real roles, the incident and alert workflow endpoints, the
 * dashboard, and control of the throwaway backend container (restart and outage tests). Passwords are generated per
 * run, kept in memory and never printed.
 */
export type Role = "admin" | "analyst" | "viewer";
type Json = Record<string, unknown>;
export type Call = { status: number; json: Json };
export type IncidentView = {
  id: string; reference: string; title: string; severity: string; priority: string; status: string; origin: string; alert_count: number;
  assignee: { id: string; username: string } | null; entities: { ips: string[]; users: string[] }; first_alert_at: string | null; last_alert_at: string | null;
  related_reference: string | null; resolved_at: string | null; closed_at: string | null; created_at: string; updated_at: string;
  resolution?: Json | null; closure?: Json | null;
  alerts?: SocAlert[]; correlation?: { alert_id: string; method: string; role: string; matched: string | null; signals: { type: string; value: string }[]; gap_seconds: number | null }[];
};
export type Activity = { id: string; kind: string; actor_username: string; ts: string; text: string | null; data: Json };

export class Lab {
  soc = new Soc();
  tokens: Record<Role, string> = { admin: "", analyst: "", viewer: "" };
  users: Record<string, { id: string; username: string }> = {};
  readonly suffix = Date.now().toString(36);

  async init() {
    await this.soc.login();
    this.tokens.admin = this.soc.token;
    for (const [key, role] of [["viewer", "viewer"], ["analyst", "analyst"], ["analyst2", "analyst"]] as const) {
      const username = `lab-${key}-${this.suffix}`;
      const password = randomBytes(12).toString("hex");
      const c = await this.soc.admin("POST", "/users", { email: `${username}@example.com`, username, password, role });
      expect(c.status, `create ${role}`).toBe(201);
      const login = await api("POST", "/auth/login", { username, password });
      expect(login.status).toBe(200);
      this.users[key] = { id: String(c.json.id), username };
      if (key !== "analyst2") this.tokens[key as Role] = String(login.json.access_token);
      else this.users.analyst2Token = { id: String(login.json.access_token), username };
    }
  }
  as = (role: Role | "none") => (method: string, path: string, body?: unknown): Promise<Call> => api(method, path, body, role === "none" ? {} : { authorization: `Bearer ${this.tokens[role]}` });
  asToken = (token: string) => (method: string, path: string, body?: unknown): Promise<Call> => api(method, path, body, { authorization: `Bearer ${token}` });
  get analyst2() { return this.asToken(this.users.analyst2Token.id); }

  detect = () => this.soc.detect();
  async correlate() {
    const r = await this.soc.admin("POST", "/incidents/correlate");
    expect(r.status).toBe(200);
    return r.json as { alerts_considered: number; incidents_created: number; alerts_attached: number; incidents_reopened: number; conflicts: number; errors: number; left_ungrouped: number };
  }
  async detectAndCorrelate() { await this.detect(); return this.correlate(); }
  async alerts(): Promise<SocAlert[]> {
    const out: SocAlert[] = [];
    let cursor: string | undefined;
    do {
      const r = await this.soc.admin("GET", `/alerts?limit=200${cursor ? `&cursor=${cursor}` : ""}`);
      expect(r.status).toBe(200);
      out.push(...(r.json.items as SocAlert[]));
      cursor = (r.json.next_cursor as string | null) ?? undefined;
    } while (cursor);
    return out;
  }
  async incidents(): Promise<IncidentView[]> {
    const out: IncidentView[] = [];
    let cursor: string | undefined;
    do {
      const r = await this.soc.admin("GET", `/incidents?limit=200${cursor ? `&cursor=${cursor}` : ""}`);
      expect(r.status).toBe(200);
      out.push(...(r.json.items as IncidentView[]));
      cursor = (r.json.next_cursor as string | null) ?? undefined;
    } while (cursor);
    return out;
  }
  async incident(id: string): Promise<IncidentView> {
    const r = await this.soc.admin("GET", `/incidents/${id}`);
    expect(r.status).toBe(200);
    return r.json as unknown as IncidentView;
  }
  async timeline(kind: "incidents" | "alerts", id: string): Promise<Activity[]> {
    const r = await this.soc.admin("GET", `/${kind}/${id}/${kind === "incidents" ? "timeline" : "history"}?limit=200`);
    expect(r.status).toBe(200);
    return r.json.items as Activity[];
  }
  /** Incidents that involve any of these account handles or addresses. */
  async incidentsFor(who: { ips?: string[]; handles?: string[] }) {
    return (await this.incidents()).filter((i) => i.entities.ips.some((p) => who.ips?.includes(p)) || i.entities.users.some((u) => who.handles?.includes(u)));
  }
  async alertsFor(who: { ips?: string[]; handles?: string[] }) {
    return (await this.alerts()).filter((a) => a.entities.ips.some((p) => who.ips?.includes(p)) || a.entities.users.some((u) => who.handles?.includes(u)));
  }

  // The throwaway backend only: restart for persistence tests, stop and start for the outage test.
  async waitHealthy() {
    await expect.poll(async () => (await fetch(`${process.env.SOC_E2E_URL}/api/v1/health`).catch(() => ({ ok: false }))).ok, { timeout: 90_000, intervals: [1_000] }).toBe(true);
  }
  async restartBackend() { compose("restart", "backend"); await this.waitHealthy(); }
  stopBackend() { compose("stop", "backend"); }
  async startBackend() { compose("start", "backend"); await this.waitHealthy(); }
}

/** Any text that must never reach an analyst: addresses, secrets and tokens. */
export const SENSITIVE = [/[a-z0-9._-]+@[a-z0-9-]+\.[a-z]{2,}/i, /["']?passw(or)?d["']?\s*[:=]\s*["']?[^\s"',}]{3,}/i, /bearer\s+[a-z0-9._-]{8,}/i, /\bapi[_-]?key\b\s*["':=]/i, /set-cookie|cookie:/i, /eyJ[a-zA-Z0-9_-]{10,}\./];
export const leaks = (value: unknown) => SENSITIVE.filter((re) => re.test(JSON.stringify(value)));
