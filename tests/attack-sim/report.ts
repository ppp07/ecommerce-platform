import { readFileSync, writeFileSync } from "node:fs";

import type { ResultsFile, ScenarioResult } from "./types";

/**
 * Turns the machine-readable results of a simulation run into the markdown tables used by the Day 25 report.
 * Usage: pnpm attack:report [results.json] [out.md]
 */
const [, , inPath = "docs/day-25-evidence/results.json", outPath = "docs/day-25-evidence/results-summary.md"] = process.argv;
const f = JSON.parse(readFileSync(inPath, "utf8")) as ResultsFile;
const s = (ms?: number) => (ms === undefined ? "n/a" : `${(ms / 1000).toFixed(1)} s`);
const alerts = (r: ScenarioResult) => (r.alerts.length ? r.alerts.map((a) => `\`${a.rule}\` ${a.severity} ×${a.count}`).join("<br>") : "none");
const expected = (r: ScenarioResult) => (r.expected.length ? r.expected.map((e) => `\`${e.rule}\` ${e.severity}${e.count ? ` ×${e.count}` : e.minCount ? ` ≥${e.minCount}` : ""}`).join("<br>") : r.kind === "negative" ? "no alert" : "none (by design)");
const row = (r: ScenarioResult) => `| ${r.id} | ${r.title} | ${r.status} | ${expected(r)} | ${alerts(r)} | ${r.requests} | ${s(r.latency.end_to_end_ms)} | ${r.false_positives.length} | ${r.incidents.length ? r.incidents.map((i) => `${i.alert_count} alerts`).join(", ") : "n/a"} |`;

const out = [
  `# Day 25 results summary`,
  ``,
  `Run \`${f.run_id}\`, generated ${f.generated_at}. Detection: ${f.environment.detection}. Limits: ${f.environment.limits.maxRequestsPerScenario} requests per scenario, ${f.environment.limits.minGapMs} ms minimum gap.`,
  ``,
  `| ID | Scenario | Status | Expected alerts | Actual alerts | Requests | Delivery + detection | False positives | Incident |`,
  `|---|---|---|---|---|---|---|---|---|`,
  ...f.scenarios.map(row),
  ``,
  `## Not tested`,
  ``,
  ...f.not_tested.map((n) => `- **${n.id} ${n.title}** (${n.status}): ${n.reason}`),
  ``,
  `## Application controls checked`,
  ``,
  ...f.scenarios.flatMap((r) => [`**${r.id}**`, ...r.controls_checked.map((c) => `- ${c.passed ? "held" : "FAILED"}: ${c.name}${c.detail ? ` (${c.detail})` : ""}`), ""]),
];
const tally = new Map<string, number>();
for (const r of f.scenarios) tally.set(r.status, (tally.get(r.status) ?? 0) + 1);
out.splice(4, 0, `Totals: ${[...tally].map(([k, v]) => `${v} ${k}`).join(", ")}, ${f.not_tested.length} NOT TESTED (catalogued).`, ``);
writeFileSync(outPath, `${out.join("\n")}\n`);
console.log(`wrote ${outPath}`);
