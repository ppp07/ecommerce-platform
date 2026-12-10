import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { Soc, type SocAlert, type SocEvent } from "../helpers/soc-real";
import type { AlertView, Check, EventView, ExpectOutcome, ExpectSpec, IncidentView, NotTested, QuietCheck, ResultsFile, ScenarioDef, ScenarioResult, Status } from "./types";

/** Explicit, small limits: the simulation can never become a load test. */
export const LIMITS = { maxRequestsPerScenario: 60, minGapMs: 100 } as const;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const view = (a: SocAlert): AlertView => ({
  id: a.id, rule: a.rule_key, severity: a.severity, count: a.count, title: a.title, description: a.description, severity_reason: a.severity_reason,
  evidence_events: a.evidence_event_ids.length, users: a.entities.users, ips: a.entities.ips, created_at: a.created_at,
});

/** Everything a scenario body may do. It records; it never decides the verdict itself. */
export class Ctx {
  requests = 0;
  readonly ips = new Set<string>();
  handle?: string;
  readonly handles = new Set<string>();
  readonly checks: Check[] = [];
  readonly notes: string[] = [];
  readonly expected: ExpectOutcome[] = [];
  readonly quiet: QuietCheck[] = [];
  readonly allowMultiple = new Set<string>();
  /** Lower time bound for metadata filters (SOC-Lite requires one). Wide enough for deliberately delayed synthetic events. */
  readonly from = new Date(Date.now() - 3 * 3_600_000).toISOString();
  marks: { attackEnd?: number; eventsVisible?: number; detectMs?: number } = {};
  constructor(readonly sim: Sim, readonly def: ScenarioDef) {}
  get soc() { return this.sim.soc; }

  /** Call before every request sent to the application: enforces the cap and a minimum gap. */
  async pace(n = 1) {
    this.requests += n;
    if (this.requests > LIMITS.maxRequestsPerScenario) throw new Error(`scenario ${this.def.id} exceeded its request limit (${LIMITS.maxRequestsPerScenario})`);
    await sleep(LIMITS.minGapMs);
  }
  attackDone() { this.marks.attackEnd = Date.now(); }
  check(name: string, passed: boolean, detail?: string) { this.checks.push({ name, passed, detail }); }
  note(s: string) { this.notes.push(s); }
  adopt(handle: string) { this.handle = this.handle ?? handle; this.handles.add(handle); }

  /** Wait until SOC-Lite stores at least `n` events of `action` from this address (or for this account). */
  async deliver(q: { ip?: string; username?: string; action: string; n: number; outcome?: string }) {
    const params: Record<string, string> = { action: q.action };
    if (q.ip) params.source_ip = q.ip;
    if (q.username) { params.username = q.username; params.from = this.from; }
    if (q.outcome) params.outcome = q.outcome;
    await this.soc.waitForEvents(params, q.n);
    this.marks.eventsVisible = Date.now();
  }

  private mine = (a: SocAlert) => a.entities.ips.some((i) => this.ips.has(i)) || a.entities.users.some((u) => this.handles.has(u));
  async alerts() { return (await this.soc.alerts()).filter(this.mine); }
  async detect() {
    const t = Date.now();
    await this.soc.detect();
    this.marks.detectMs = Date.now() - t;
  }
  /** Run detection and require a matching alert. Records the outcome whether it is found or not. */
  async expectAlert(spec: ExpectSpec) {
    const mine = (await this.alerts()).filter((a) => a.rule_key === spec.rule);
    const hit = mine.find((a) => a.severity === spec.severity && (spec.count === undefined || a.count === spec.count) && (spec.minCount === undefined || a.count >= spec.minCount));
    const first = hit ?? mine[0];
    this.expected.push({
      ...spec, found: Boolean(hit), alert: first ? view(first) : undefined,
      reason: hit ? undefined : first ? `found ${first.severity}/count ${first.count}, expected ${spec.severity}/${spec.count ?? `>=${spec.minCount}`}` : "no alert raised",
      seen_after_ms: hit && this.marks.attackEnd ? Date.now() - this.marks.attackEnd : undefined,
    });
  }
  /** Require that NO alert of this rule exists for this actor right now (below-threshold and benign checks). */
  async expectQuiet(rule: string, label: string) {
    const found = (await this.alerts()).filter((a) => a.rule_key === rule);
    this.quiet.push({ rule, label, passed: found.length === 0 });
  }
  async allEvents(): Promise<SocEvent[]> {
    const seen = new Map<string, SocEvent>();
    for (const ip of this.ips) for (const e of await this.soc.events({ source_ip: ip })) seen.set(e.id, e);
    for (const h of this.handles) for (const e of await this.soc.events({ username: h, from: this.from })) seen.set(e.id, e);
    return [...seen.values()];
  }
}

export class Sim {
  readonly runId = `d25-${Date.now().toString(36)}`;
  readonly results: ScenarioResult[] = [];
  constructor(readonly soc: Soc) {}

  async scenario(def: ScenarioDef, body: (c: Ctx) => Promise<void>): Promise<ScenarioResult> {
    const c = new Ctx(this, def);
    const started = Date.now();
    let error: string | undefined;
    try { await body(c); } catch (e) { error = e instanceof Error ? e.message.split("\n").map((l) => l.trim()).filter(Boolean).slice(-3).join(" | ").slice(0, 400) : String(e); }
    const ended = Date.now();

    const alerts = await c.alerts().catch(() => [] as SocAlert[]);
    const events = await c.allEvents().catch(() => [] as SocEvent[]);
    const falsePositives: ScenarioResult["false_positives"] = [];
    for (const q of c.quiet) if (!q.passed) for (const a of alerts.filter((x) => x.rule_key === q.rule)) falsePositives.push({ rule: a.rule_key, severity: a.severity, count: a.count, why: q.label });
    if (def.kind === "negative") for (const a of alerts) falsePositives.push({ rule: a.rule_key, severity: a.severity, count: a.count, why: "benign activity must raise no alert" });
    // One rule must not alert twice for the same actor (retries and re-runs must not duplicate).
    const byRule = new Map<string, number>();
    for (const a of alerts) byRule.set(a.rule_key, (byRule.get(a.rule_key) ?? 0) + 1);
    for (const [rule, n] of byRule) if (n > 1 && !c.allowMultiple.has(rule)) falsePositives.push({ rule, severity: "n/a", count: n, why: "duplicate alerts for one actor" });

    const found = c.expected.filter((e) => e.found).length;
    const controlsOk = c.checks.every((k) => k.passed);
    let status: ScenarioResult["status"];
    if (def.kind === "negative") status = falsePositives.length === 0 && !error ? "CLEAN" : "FALSE POSITIVE";
    else if (!def.detectionExpected) status = controlsOk && !error && alerts.length === 0 ? "BLOCKED BY APPLICATION" : "NOT DETECTED";
    else if (c.expected.length > 0 && found === c.expected.length) status = "DETECTED";
    else if (found > 0) status = "PARTIALLY DETECTED";
    else status = "NOT DETECTED";

    if (error && (status === "DETECTED" || status === "PARTIALLY DETECTED")) status = "NOT TESTED"; // an aborted scenario proves nothing
    const end = c.marks.attackEnd ?? ended;
    const incidents: IncidentView[] = [];
    const inc = await c.soc.admin("GET", "/incidents?limit=200").catch(() => undefined);
    if (inc && Array.isArray(inc.json.items)) {
      for (const i of inc.json.items as { id: string; alert_count: number; severity?: string; entities: { users: string[]; ips: string[] } }[]) {
        if (i.entities.users.some((u) => c.handles.has(u)) || i.entities.ips.some((p) => c.ips.has(p))) incidents.push({ id: i.id, alert_count: i.alert_count, severity: i.severity, users: i.entities.users, ips: i.entities.ips });
      }
    }
    const result: ScenarioResult = {
      ...def, run_id: this.runId, started_at: new Date(started).toISOString(), ended_at: new Date(ended).toISOString(), duration_ms: ended - started, requests: c.requests,
      actor: { handle: c.handle, ips: [...c.ips] },
      events: events.map((e): EventView => ({ id: e.id, action: e.action, outcome: e.outcome, severity: e.severity, source_app: e.source_app, source_ip: e.source_ip, reason: typeof e.metadata.reason === "string" ? e.metadata.reason : undefined })),
      expected: c.expected, quiet: c.quiet, controls_checked: c.checks, alerts: alerts.map(view), incidents,
      latency: { delivery_ms: c.marks.eventsVisible ? c.marks.eventsVisible - end : undefined, detect_run_ms: c.marks.detectMs, end_to_end_ms: c.expected.find((e) => e.found && e.seen_after_ms)?.seen_after_ms },
      false_positives: falsePositives, false_negatives: c.expected.filter((e) => !e.found).map(({ rule, severity, count, minCount, label }) => ({ rule, severity, count, minCount, label })),
      status, notes: c.notes, error,
    };
    this.results.push(result);
    return result;
  }

  write(path: string, env: ResultsFile["environment"], notTested: NotTested[]) {
    mkdirSync(dirname(path), { recursive: true });
    const file: ResultsFile = { schema: 1, run_id: this.runId, generated_at: new Date().toISOString(), environment: env, scenarios: this.results, not_tested: notTested };
    writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
  }
}
export type { Status };
