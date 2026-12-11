import { readFileSync, writeFileSync } from "node:fs";

import type { NotTested, Result } from "./record";

/** Turns the machine-readable Day 26 results into the markdown tables used by the report. Usage: pnpm incident:report [in.json] [out.md] */
const [, , inPath = "docs/day-26-evidence/results.json", outPath = "docs/day-26-evidence/results-summary.md"] = process.argv;
const f = JSON.parse(readFileSync(inPath, "utf8")) as { generated_at: string; environment: Record<string, string>; scenarios: Result[]; not_tested: NotTested[] };
const ms = (v?: number) => (v === undefined ? "" : v < 1000 ? `${v} ms` : `${(v / 1000).toFixed(1)} s`);
const tally = new Map<string, number>();
for (const s of f.scenarios) tally.set(s.verdict, (tally.get(s.verdict) ?? 0) + 1);
const total = f.scenarios.reduce((t, s) => t + s.checks.length, 0);
const failed = f.scenarios.reduce((t, s) => t + s.checks.filter((c) => !c.passed).length, 0);

const out = [
  "# Day 26 results summary",
  "",
  `Generated ${f.generated_at}. Correlation: ${f.environment.correlation}. Detection: ${f.environment.detection}.`,
  "",
  `Verdicts: ${[...tally].map(([k, v]) => `${v} ${k}`).join(", ")}. ${total} checks, ${failed} failed. ${f.not_tested.length} items not covered (below).`,
  "",
  "| ID | Group | Scenario | Verdict | Checks | Incident(s) | Alerts | Timings |",
  "|---|---|---|---|---|---|---|---|",
  ...f.scenarios.map((s) => `| ${s.id} | ${s.group} | ${s.title} | ${s.verdict} | ${s.checks.filter((c) => c.passed).length}/${s.checks.length} | ${(s.ids.incident_references ?? s.ids.incidents ?? []).slice(0, 3).join(", ")} | ${(s.ids.alerts ?? []).length} | ${Object.entries(s.timings_ms).map(([k, v]) => `${k} ${ms(v)}`).join("; ")} |`),
  "",
  "## Limitations recorded by scenarios",
  "",
  ...f.scenarios.filter((s) => s.limitation).map((s) => `- **${s.id}** (${s.verdict}): ${s.limitation}`),
  "",
  "## Not supported / not tested",
  "",
  ...f.not_tested.map((n) => `- **${n.id} ${n.title}** (${n.verdict}): ${n.reason}`),
  "",
  "## Checks",
  "",
  ...f.scenarios.flatMap((s) => [`### ${s.id} ${s.title}`, "", ...s.checks.map((c) => `- ${c.passed ? "passed" : "FAILED"}: ${c.name}${c.detail ? ` (${c.detail})` : ""}`), ...(s.notes.length ? ["", ...s.notes.map((n) => `> ${n}`)] : []), ""]),
];
writeFileSync(outPath, `${out.join("\n")}\n`);
console.log(`wrote ${outPath}`);
