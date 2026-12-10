import { test, expect } from "@playwright/test";

import { cleanupTestData } from "../helpers/db";
import { Soc } from "../helpers/soc-real";
import { BODIES, DEFS, NOT_TESTED } from "../attack-sim/scenarios";
import { LIMITS, Sim } from "../attack-sim/sim";

/**
 * Day 25: controlled attack simulation against the local APORIA build and an isolated SOC-Lite.
 * Each scenario asserts that the application controls held, that no false positive was raised, and that the
 * recorded status equals the status we expect. Results are written as machine-readable JSON.
 * Select scenarios with ATTACK_ONLY=A1,B1. Needs the throwaway stack (docs/DAY-25-ATTACK-SIMULATION.md).
 */
const E = process.env;
test.skip(!E.PW_ATTACK_SIM, "run with PW_ATTACK_SIM=1 against the throwaway SOC-Lite stack");
test.describe.configure({ mode: "serial" });

const soc = new Soc();
const sim = new Sim(soc);
const only = E.ATTACK_ONLY?.split(",").map((s) => s.trim()).filter(Boolean);
const OUT = E.ATTACK_SIM_OUT ?? "docs/day-25-evidence/results.json";

test.beforeAll(() => soc.login());
test.afterAll(async () => {
  const { json } = await soc.admin("GET", "/rules");
  sim.write(OUT, {
    soc_lite: E.SOC_E2E_URL ?? "",
    aporia: E.PW_ORIGIN ?? "http://localhost:3100",
    detection: `on-demand (POST /detection/run); ${((json.items as unknown[]) ?? []).length} rules`,
    limits: LIMITS,
  }, NOT_TESTED);
  await cleanupTestData();
});

for (const def of DEFS.filter((d) => !only || only.includes(d.id))) {
  test(`${def.id} ${def.title}`, async ({ browser }) => {
    test.setTimeout(def.timeoutMs ?? 180_000);
    const r = await sim.scenario(def, (c) => BODIES[def.id](c, { browser }));
    const failed = r.controls_checked.filter((k) => !k.passed).map((k) => k.name);
    expect(r.error, "scenario error").toBeUndefined();
    expect(failed, "application controls / checks").toEqual([]);
    expect(r.false_positives, "false positives").toEqual([]);
    expect(r.status).toBe(def.expectedStatus);
  });
}
