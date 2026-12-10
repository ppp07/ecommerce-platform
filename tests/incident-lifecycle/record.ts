import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** Day 26 result vocabulary. A verdict is computed from checks, never from an HTTP status alone. */
export type Verdict = "PASSED" | "FAILED" | "PARTIALLY VALIDATED" | "NOT SUPPORTED" | "NOT TESTED";
export type Check = { name: string; passed: boolean; detail?: string };
export type Def = { id: string; group: string; title: string; expected: Verdict };
export type Ids = { aporia_events?: number; soc_events?: string[]; alerts?: string[]; incidents?: string[]; incident_references?: string[] };
export type Result = Def & {
  verdict: Verdict;
  checks: Check[];
  ids: Ids;
  notes: string[];
  limitation?: string;
  timings_ms: Record<string, number>;
  started_at: string;
  ended_at: string;
  error?: string;
};
export type NotTested = { id: string; title: string; reason: string; verdict: "NOT TESTED" | "NOT SUPPORTED" };

export class Run {
  checks: Check[] = [];
  notes: string[] = [];
  ids: Ids = {};
  timings: Record<string, number> = {};
  limitation?: string;
  unsupportedReason?: string;
  check(name: string, passed: boolean, detail?: string) {
    this.checks.push({ name, passed, detail });
    return passed;
  }
  note(text: string) { this.notes.push(text); }
  /** Behaviour differs from what the brief hoped for: record it honestly as a limitation, not a pass. */
  partial(reason: string) { this.limitation = reason; }
  unsupported(reason: string) { this.unsupportedReason = reason; }
  add(kind: "soc_events" | "alerts" | "incidents" | "incident_references", ...values: string[]) {
    const list = (this.ids[kind] ??= []);
    for (const v of values) if (!list.includes(v)) list.push(v);
  }
  async time<T>(label: string, f: () => Promise<T>) {
    const t = Date.now();
    try { return await f(); } finally { this.timings[label] = Date.now() - t; }
  }
}

export class Recorder {
  results: Result[] = [];
  async scenario(def: Def, body: (r: Run) => Promise<void>): Promise<Result> {
    const r = new Run();
    const started = Date.now();
    let error: string | undefined;
    try { await body(r); } catch (e) { error = e instanceof Error ? e.message.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 4).join(" | ").slice(0, 500) : String(e); }
    const failed = r.checks.some((c) => !c.passed);
    const verdict: Verdict = error || failed ? "FAILED" : r.unsupportedReason ? "NOT SUPPORTED" : r.limitation ? "PARTIALLY VALIDATED" : "PASSED";
    const res: Result = { ...def, verdict, checks: r.checks, ids: r.ids, notes: r.notes, limitation: r.limitation ?? r.unsupportedReason, timings_ms: r.timings, started_at: new Date(started).toISOString(), ended_at: new Date().toISOString(), error };
    this.results.push(res);
    return res;
  }
  write(path: string, env: Record<string, unknown>, notTested: NotTested[]) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify({ schema: 1, generated_at: new Date().toISOString(), environment: env, scenarios: this.results, not_tested: notTested }, null, 2)}\n`);
  }
}
