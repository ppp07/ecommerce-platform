/** Result vocabulary of the Day 25 attack simulation. Machine readable: `results.json` is exactly `ResultsFile`. */
export type Status = "DETECTED" | "PARTIALLY DETECTED" | "NOT DETECTED" | "BLOCKED BY APPLICATION" | "NOT TESTED";
/** Benign scenarios are not attacks, so they report a false-positive verdict instead of a detection status. */
export type NegativeVerdict = "CLEAN" | "FALSE POSITIVE";
export type Kind = "attack" | "negative" | "evasion" | "synthetic" | "limitation";

export type ScenarioDef = {
  id: string;
  title: string;
  category: string;
  kind: Kind;
  /** What the actor does, in plain words. */
  summary: string;
  /** How it is exercised: real application behaviour, or a labelled synthetic event. */
  method: string;
  /** Application controls expected to stop or contain the action. */
  controls: string[];
  /** False when the application stops the action before any event exists (so SOC-Lite is not expected to see it). */
  detectionExpected: boolean;
  expectedStatus: Status | NegativeVerdict;
  /** Honest note for scenarios whose expected outcome is a known gap. */
  limitation?: string;
  timeoutMs?: number;
};

export type ExpectSpec = { rule: string; severity: string; count?: number; minCount?: number; label?: string };
export type AlertView = { id: string; rule: string; severity: string; count: number; title: string; description: string; severity_reason: string; evidence_events: number; users: string[]; ips: string[]; created_at: string };
export type ExpectOutcome = ExpectSpec & { found: boolean; alert?: AlertView; reason?: string; seen_after_ms?: number };
export type Check = { name: string; passed: boolean; detail?: string };
export type QuietCheck = { rule: string; label: string; passed: boolean };
export type EventView = { id: string; action: string; outcome: string; severity: string; source_app: string; source_ip: string; reason?: string };
export type IncidentView = { id: string; alert_count: number; severity?: string; users: string[]; ips: string[] };

export type ScenarioResult = ScenarioDef & {
  run_id: string;
  started_at: string;
  ended_at: string;
  duration_ms: number;
  /** Requests the simulation itself sent to the application (bounded by LIMITS). */
  requests: number;
  actor: { handle?: string; ips: string[] };
  events: EventView[];
  expected: ExpectOutcome[];
  quiet: QuietCheck[];
  controls_checked: Check[];
  alerts: AlertView[];
  incidents: IncidentView[];
  latency: { delivery_ms?: number; detect_run_ms?: number; end_to_end_ms?: number };
  false_positives: { rule: string; severity: string; count: number; why: string }[];
  false_negatives: ExpectSpec[];
  status: Status | NegativeVerdict;
  notes: string[];
  error?: string;
};

export type NotTested = { id: string; title: string; reason: string; status: "NOT TESTED" };
export type ResultsFile = {
  schema: 1;
  run_id: string;
  generated_at: string;
  environment: { soc_lite: string; aporia: string; detection: string; limits: { maxRequestsPerScenario: number; minGapMs: number } };
  scenarios: ScenarioResult[];
  not_tested: NotTested[];
};
