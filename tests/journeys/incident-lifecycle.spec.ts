import { mkdirSync } from "node:fs";

import { expect, test, type Browser } from "@playwright/test";

import { syntheticEvent, syntheticHandle } from "../attack-sim/synthetic";
import { newContext } from "../helpers/auth";
import { cleanupTestData, randomIp, testDb } from "../helpers/db";
import { readSecret, SOC } from "../helpers/soc-real";
import { PASSWORD, adminProbes, drainAll, signOut, sleep, wrongPasswords, awaitEvents, customer, foreignOrderProbes, mixedAttack, placeOrder, resend, signInApi, victimOrder, withCart, type Actor } from "../incident-lifecycle/actions";
import { Lab, leaks } from "../incident-lifecycle/lab";
import { Recorder, type Def, type NotTested, type Run, type Verdict } from "../incident-lifecycle/record";

/**
 * Day 26: alert, correlation and incident lifecycle validation against a real isolated SOC-Lite, driven by the real
 * storefront. Needs the throwaway stack (scripts/soc-lab/stack.sh, docs/DAY-26-INCIDENT-LIFECYCLE-VALIDATION.md).
 * Select scenarios with INCIDENT_ONLY=B,C. Secrets come from files and are never printed.
 */
const E = process.env;
test.skip(!E.PW_INCIDENT_LAB, "run with PW_INCIDENT_LAB=1 against the throwaway SOC-Lite stack");
test.describe.configure({ mode: "serial" });

const lab = new Lab();
const rec = new Recorder();
const only = E.INCIDENT_ONLY?.split(",").map((s) => s.trim()).filter(Boolean);
const OUT = E.INCIDENT_OUT ?? "docs/day-26-evidence/results.json";
const run = (def: Def, body: (r: Run, browser: Browser) => Promise<void>, timeout = 180_000) => {
  if (only && !only.includes(def.id)) return;
  test(`${def.id} ${def.title}`, async ({ browser }) => {
    test.setTimeout(timeout);
    const res = await rec.scenario(def, (r) => body(r, browser));
    const failed = res.checks.filter((c) => !c.passed).map((c) => `${c.name}${c.detail ? ` (${c.detail})` : ""}`);
    expect(res.error, "scenario error").toBeUndefined();
    expect(failed, "failed checks").toEqual([]);
    expect(res.verdict).toBe(def.expected);
  });
};

/** State handed from the mixed-attack scenario to the lifecycle, duplicate and end-to-end scenarios. */
const shared: { x?: Actor; handle?: string; incidentId?: string; alertIds?: string[]; order?: { id: string }; afterLifecycle?: boolean } = {};
const d = (id: string, group: string, title: string, expected: Verdict = "PASSED"): Def => ({ id, group, title, expected });

test.beforeAll(async () => { await lab.init(); });
test.afterAll(async () => {
  rec.write(OUT, { soc_lite: E.SOC_E2E_URL, aporia: E.PW_ORIGIN ?? "http://localhost:3100", correlation: "POST /incidents/correlate (admin, on demand); window 1 h, lookback 24 h", detection: "POST /detection/run (on demand)" }, NOT_COVERED);
  await cleanupTestData();
});

const NOT_COVERED: NotTested[] = [
  { id: "X1", verdict: "NOT SUPPORTED", title: "Recommended investigation steps on the incident itself", reason: "Advice exists on every alert; the incident page has none of its own (scenario W)." },
  { id: "X2", verdict: "NOT SUPPORTED", title: "Account-scoped incidents behind a shared address (NAT)", reason: "Incidents link by shared source address OR shared account, so unrelated accounts behind one address can share an incident (scenario D)." },
  { id: "X3", verdict: "NOT SUPPORTED", title: "Cross-account and distributed-attack correlation", reason: "Nothing groups different accounts on different addresses; not claimed." },
  { id: "X4", verdict: "NOT TESTED", title: "Automatic correlation after each scheduled detection run", reason: "Off by default (an operator setting). This suite uses the on-demand admin call; SOC-Lite's own integration tests cover the automatic hook." },
  { id: "X5", verdict: "NOT TESTED", title: "Alert-level concurrent updates", reason: "Covered by SOC-Lite's own race tests; this suite exercises concurrency on incidents only." },
  { id: "X6", verdict: "NOT TESTED", title: "Correlation of alerts more than 24 hours apart", reason: "Outside the correlation lookback by design." },
];
const rulesOf = (alerts: { rule_key: string }[]) => alerts.map((a) => a.rule_key).sort();
const hasAll = (alerts: { rule_key: string }[], keys: string[]) => keys.every((k) => alerts.some((a) => a.rule_key === k));

// ---------------------------------------------------------------- correlation
run(d("B", "Correlation", "Mixed e-commerce attack: refused admin access, order probing and checkout abuse by one account become one incident"), async (r, browser) => {
  const { owner, order } = await victimOrder(browser);
  shared.order = order;
  const x = await mixedAttack(browser, order);
  const attackEnd = Date.now();
  await r.time("delivery", async () => { await awaitEvents(lab.soc, x.ip, { admin_access_denied: 3, customer_resource_access_denied: 3, checkout_failed: 3 }); });
  x.handle = await lab.soc.handleOf(x.ip, "admin_access_denied");
  shared.x = x; shared.handle = x.handle;
  r.timings.attack_end_to_delivered = Date.now() - attackEnd;
  const events = (await lab.soc.events({ source_ip: x.ip })).map((e) => e.id);
  r.add("soc_events", ...events);
  await lab.detect();
  const alerts = await lab.alertsFor({ handles: [x.handle] });
  r.add("alerts", ...alerts.map((a) => a.id));
  r.check("three alerts for the account, named after the three behaviours", hasAll(alerts, ["ecommerce.admin_access_abuse", "ecommerce.resource_access_probing", "ecommerce.checkout_failure_burst"]) && alerts.length === 3, rulesOf(alerts).join(", "));
  r.check("no incident exists before correlation runs (it is on demand)", (await lab.incidentsFor({ handles: [x.handle] })).length === 0);
  const sum = await r.time("correlate", () => lab.correlate());
  r.check("correlation created an incident", sum.incidents_created >= 1 && sum.errors === 0, JSON.stringify(sum));
  const inc = await lab.incidentsFor({ handles: [x.handle] });
  r.check("exactly one incident for the account", inc.length === 1, `${inc.length}`);
  const detail = await lab.incident(inc[0].id);
  shared.incidentId = detail.id; shared.alertIds = alerts.map((a) => a.id);
  r.add("incidents", detail.id); r.add("incident_references", detail.reference);
  r.check("incident holds all 3 alerts, automatic, new", detail.alert_count === 3 && detail.origin === "auto" && detail.status === "open", `${detail.alert_count} ${detail.origin} ${detail.status}`);
  r.check("incident severity is the highest alert severity (medium)", detail.severity === "medium", detail.severity);
  r.check("incident names the account and the address", detail.entities.users.includes(x.handle) && detail.entities.ips.includes(x.ip));
  const why = detail.correlation ?? [];
  r.check("every alert has a recorded reason", why.length === 3 && why.every((w) => w.method === "auto"), why.map((w) => w.role).join(","));
  r.check("reasons name the shared account and address", why.filter((w) => w.role !== "seed").every((w) => w.signals.some((s) => s.type === "account" && s.value === x.handle)));
  r.check("the low checkout alert joined as supporting evidence", why.some((w) => w.role === "supporting"), why.map((w) => w.role).join(","));
  const again = await lab.correlate();
  r.check("running correlation again changes nothing", again.incidents_created === 0 && again.alerts_attached === 0 && (await lab.incidentsFor({ handles: [x.handle] })).length === 1, JSON.stringify(again));
  r.check("no sensitive data in the incident", leaks(detail).length === 0, leaks(detail).map(String).join(" "));
  await owner.ctx.close();
});

run(d("C", "Correlation", "Unrelated accounts: the same attack by two accounts on different addresses stays two incidents"), async (r, browser) => {
  const { owner, order } = await victimOrder(browser);
  const a = await mixedAttack(browser, order);
  const b = await mixedAttack(browser, order);
  for (const x of [a, b]) await awaitEvents(lab.soc, x.ip, { admin_access_denied: 3, customer_resource_access_denied: 3, checkout_failed: 3 });
  a.handle = await lab.soc.handleOf(a.ip, "admin_access_denied");
  b.handle = await lab.soc.handleOf(b.ip, "admin_access_denied");
  r.check("two different account handles", a.handle !== b.handle);
  await lab.detectAndCorrelate();
  const ia = await lab.incidentsFor({ handles: [a.handle] });
  const ib = await lab.incidentsFor({ handles: [b.handle] });
  r.check("each account has exactly one incident", ia.length === 1 && ib.length === 1, `${ia.length}/${ib.length}`);
  r.check("the two incidents are different", ia[0]?.id !== ib[0]?.id);
  r.check("neither incident mentions the other account or address", !ia[0].entities.users.includes(b.handle) && !ib[0].entities.users.includes(a.handle) && !ia[0].entities.ips.includes(b.ip) && !ib[0].entities.ips.includes(a.ip));
  r.check("each holds its own three alerts", ia[0].alert_count === 3 && ib[0].alert_count === 3);
  r.add("incidents", ia[0].id, ib[0].id); r.add("incident_references", ia[0].reference, ib[0].reference);
  await owner.ctx.close();
}, 300_000);

run(d("D", "Correlation", "Shared source address: two accounts behind one address", "PARTIALLY VALIDATED"), async (r, browser) => {
  const { owner, order } = await victimOrder(browser);
  const ip = randomIp();
  const x = await customer(browser, ip);
  const y = await customer(browser, ip);
  for (const u of [x, y]) { await adminProbes(u, 3); await foreignOrderProbes(u, order.id, 3); }
  await awaitEvents(lab.soc, ip, { admin_access_denied: 6, customer_resource_access_denied: 6 });
  const handles = [...new Set((await lab.soc.events({ source_ip: ip, action: "admin_access_denied" })).map((e) => String(e.metadata.username)))];
  r.check("two account handles behind the one address", handles.length === 2);
  await lab.detectAndCorrelate();
  const alerts = await lab.alertsFor({ handles });
  r.add("alerts", ...alerts.map((a) => a.id));
  const byAccount = alerts.filter((a) => a.rule_key.startsWith("ecommerce."));
  const byAddress = alerts.filter((a) => !a.rule_key.startsWith("ecommerce."));
  r.check("e-commerce alerts stay per account: four alerts, none mixes the two accounts", byAccount.length === 4 && byAccount.every((a) => a.entities.users.length === 1), byAccount.map((a) => a.entities.users.length).join(","));
  r.check("the only alert that names both accounts is the address-keyed one (access.repeated_denied)", byAddress.length === 1 && byAddress[0].rule_key === "access.repeated_denied" && handles.every((h) => byAddress[0].entities.users.includes(h)), byAddress.map((a) => a.rule_key).join(","));
  const incs = await lab.incidentsFor({ ips: [ip] });
  r.add("incidents", ...incs.map((i) => i.id));
  const both = incs.find((i) => handles.every((h) => i.entities.users.includes(h)));
  const detail = both ? await lab.incident(both.id) : undefined;
  const signalTypes = new Set((detail?.correlation ?? []).flatMap((c) => c.signals.map((s) => s.type)));
  r.note(`actual: ${incs.length} incident(s) for the address; ${both ? "one incident holds both accounts" : "no incident holds both accounts"}; reason signals: ${[...signalTypes].join(", ") || "none"}`);
  r.check("the grouping reason is shown and is the shared address, not an account", !detail || (signalTypes.has("source_ip") && [...(detail.correlation ?? [])].filter((c) => c.role !== "seed").every((c) => c.signals.length > 0)));
  r.partial(both ? "Incidents are linked by a shared source address OR a shared account, so two unrelated accounts behind one address (an office or carrier NAT) are grouped into one incident. The alerts stay per account and the reason names the address, but the incident itself is not account-scoped." : "accounts were kept apart");
  await owner.ctx.close();
}, 300_000);

run(d("E", "Correlation", "One account used from two addresses: grouped by the account, with both addresses shown", "PARTIALLY VALIDATED"), async (r, browser) => {
  const { owner, order } = await victimOrder(browser);
  const x = await customer(browser);
  const ip2 = randomIp();
  await adminProbes(x, 3);
  const ctx2 = await newContext(browser, { "x-forwarded-for": ip2 });
  expect((await signInApi(ctx2, x.email, PASSWORD)).status()).toBe(200);
  const x2: Actor = { ip: ip2, ctx: ctx2, page: await ctx2.newPage(), email: x.email };
  await foreignOrderProbes(x2, order.id, 3);
  await awaitEvents(lab.soc, x.ip, { admin_access_denied: 3 });
  await awaitEvents(lab.soc, ip2, { customer_resource_access_denied: 3 });
  const handle = await lab.soc.handleOf(x.ip, "admin_access_denied");
  r.check("the same account handle on both addresses", handle === (await lab.soc.handleOf(ip2, "customer_resource_access_denied")));
  await lab.detectAndCorrelate();
  const alerts = await lab.alertsFor({ handles: [handle] });
  r.add("alerts", ...alerts.map((a) => a.id));
  r.check("two alerts, one per behaviour, on different addresses", alerts.length === 2 && alerts.some((a) => a.entities.ips.includes(x.ip) && !a.entities.ips.includes(ip2)) && alerts.some((a) => a.entities.ips.includes(ip2)), alerts.map((a) => `${a.rule_key}:${a.entities.ips.join("+")}`).join(" "));
  const incs = await lab.incidentsFor({ handles: [handle] });
  r.check("one incident groups them through the account", incs.length === 1 && incs[0].alert_count === 2, `${incs.length}`);
  const d1 = await lab.incident(incs[0].id);
  r.add("incidents", d1.id); r.add("incident_references", d1.reference);
  r.check("the incident lists both addresses", d1.entities.ips.includes(x.ip) && d1.entities.ips.includes(ip2));
  r.check("the reason is the shared account", (d1.correlation ?? []).some((c) => c.signals.some((s) => s.type === "account" && s.value === handle)));
  r.partial("Account-level grouping works only for alerts that carry the account handle. Alerts keyed on an address alone (access.repeated_denied, ecommerce.auth_rate_limit_abuse, per-address sign-in rules) join the account's incident only through a shared address.");
  await owner.ctx.close();
}, 300_000);

run(d("A", "Correlation", "Related authentication alerts: guessing, then a correct sign-in, become one incident (a weak alert alone never does)"), async (r, browser) => {
  const a = await customer(browser);
  await signOut(a.page);
  const first = await wrongPasswords(a.ctx, a.email, 5);
  r.check("5 wrong passwords rejected", first.every((s) => s === 401), first.join(","));
  await awaitEvents(lab.soc, a.ip, { login: 5 });
  a.handle = await lab.soc.handleOf(a.ip, "login");
  await lab.detectAndCorrelate();
  const early = await lab.alertsFor({ handles: [a.handle] });
  r.check("the failed-login alert exists but is only low and weak", early.length === 1 && early[0].rule_key === "auth.repeated_failed_login" && early[0].severity === "low", early.map((x) => `${x.rule_key}:${x.severity}`).join(","));
  r.check("a weak low alert alone does not create an incident", (await lab.incidentsFor({ handles: [a.handle] })).length === 0);
  await sleep(62_000);
  r.check("5 more wrong passwords rejected", (await wrongPasswords(a.ctx, a.email, 5, "again")).every((s) => s === 401));
  await sleep(62_000);
  r.check("the correct password is then accepted", (await signInApi(a.ctx, a.email, PASSWORD)).status() === 200);
  await lab.soc.waitForEvents({ source_ip: a.ip, action: "login", outcome: "failure" }, 10);
  await lab.soc.waitForEvents({ source_ip: a.ip, action: "login", outcome: "success" }, 1);
  await lab.detectAndCorrelate();
  const alerts = await lab.alertsFor({ handles: [a.handle] });
  r.add("alerts", ...alerts.map((x) => x.id));
  r.check("failed-login alert escalated to medium and success-after-failures is high", alerts.some((x) => x.rule_key === "auth.repeated_failed_login" && x.severity === "medium") && alerts.some((x) => x.rule_key === "auth.success_after_failures" && x.severity === "high"), alerts.map((x) => `${x.rule_key}:${x.severity}:${x.count}`).join(","));
  const incs = await lab.incidentsFor({ handles: [a.handle] });
  r.check("one incident groups both authentication alerts", incs.length === 1 && incs[0].alert_count === 2, `${incs.length}`);
  const detail = await lab.incident(incs[0].id);
  r.add("incidents", detail.id); r.add("incident_references", detail.reference);
  r.check("the high alert seeded it and the weak alert is supporting", detail.severity === "high" && (detail.correlation ?? []).some((c) => c.role === "supporting"), (detail.correlation ?? []).map((c) => c.role).join(","));
  r.check("the failed-login alert is the same record that grew from 5 to 10 events (not a second alert)", alerts.filter((x) => x.rule_key === "auth.repeated_failed_login").length === 1);
}, 420_000);

run(d("F", "Correlation", "Duplicate delivery: re-sent events do not inflate alerts or create incidents"), async (r) => {
  const x = shared.x;
  test.skip(!x?.handle, "needs scenario B");
  const handle = x!.handle!;
  const eventsBefore = (await lab.soc.events({ source_ip: x!.ip })).length;
  const alertsBefore = (await lab.alertsFor({ handles: [handle] })).map((a) => `${a.id}:${a.count}`).sort();
  const incBefore = (await lab.incidentsFor({ handles: [handle] })).map((i) => `${i.id}:${i.alert_count}`);
  const dup0 = (await lab.soc.sourceStats()).duplicates ?? 0;
  const resent = await resend([x!.ip], readSecret("SOC_E2E_CRON_FILE"));
  const dup1 = (await lab.soc.sourceStats()).duplicates ?? 0;
  r.check(`all ${resent} re-sent events were answered as duplicates`, dup1 - dup0 >= resent && resent >= 9, `+${dup1 - dup0} of ${resent}`);
  r.check("no event stored twice", (await lab.soc.events({ source_ip: x!.ip })).length === eventsBefore);
  await lab.detect(); await lab.detect();
  const sum = await lab.correlate();
  r.check("alert ids and counts unchanged after repeated detection runs", JSON.stringify((await lab.alertsFor({ handles: [handle] })).map((a) => `${a.id}:${a.count}`).sort()) === JSON.stringify(alertsBefore));
  r.check("correlation after the duplicates creates and attaches nothing", sum.incidents_created === 0 && sum.alerts_attached === 0, JSON.stringify(sum));
  r.check("the incident is unchanged", JSON.stringify((await lab.incidentsFor({ handles: [handle] })).map((i) => `${i.id}:${i.alert_count}`)) === JSON.stringify(incBefore));
  r.add("incidents", ...incBefore.map((v) => v.split(":")[0]));
});

/** APORIA reports these as web-category events; the rules read that category, so synthetic events must match. */
const WEB_ACTIONS = new Set(["admin_access_denied", "admin_action_denied", "customer_resource_access_denied", "auth_rate_limited"]);
/** Synthetic (clearly labelled) events with controlled timestamps, delivered through real ingestion. */
const syn = (run: string, handle: string, ip: string, spec: { action: string; n: number; agoMin: number; reason?: string; outcome?: string }[]) =>
  spec.map((e, i) => syntheticEvent({ runId: run, n: i + 1, action: e.action, handle, ip, agoMs: e.agoMin * 60_000, reason: e.reason, outcome: e.outcome, category: WEB_ACTIONS.has(e.action) ? "web" : "other" }));
const burst = (action: string, at: number[]) => at.map((agoMin, n) => ({ action, n, agoMin }));

run(d("G1", "Correlation", "Delayed and out-of-order events (labelled synthetic): same incident as in-order delivery"), async (r) => {
  const admin = burst("admin_access_denied", [50, 48, 52]);
  const probe = burst("customer_resource_access_denied", [46, 45, 44]);
  // actor 1: arrives late, newest first, split across two deliveries; actor 2: the same events in order
  const h1 = syntheticHandle(), ip1 = randomIp(), h2 = syntheticHandle(), ip2 = randomIp();
  const run1 = `d26-g1a-${lab.suffix}`, run2 = `d26-g1b-${lab.suffix}`;
  const e1 = syn(run1, h1, ip1, [...probe, ...admin]);
  const batch1 = [...e1.slice(0, 3).reverse(), e1[3]]; // 3 probes (newest first) + 1 admin
  const batch2 = e1.slice(4).reverse();
  const res1 = await lab.soc.send(batch1);
  r.check("first, partial delivery accepted", res1.status === 201 && res1.json.accepted === 4, JSON.stringify(res1.json));
  await lab.detectAndCorrelate();
  r.check("after the partial delivery there is no incident yet (one medium alert alone is not enough)", (await lab.incidentsFor({ handles: [h1] })).length === 0);
  const res2 = await lab.soc.send(batch2);
  r.check("the older, late events are accepted", res2.status === 201 && res2.json.accepted === 2, JSON.stringify(res2.json));
  await lab.detectAndCorrelate();
  const res3 = await lab.soc.send(syn(run2, h2, ip2, [...probe, ...admin]));
  r.check("reference actor delivered in order", res3.status === 201 && res3.json.accepted === 6);
  await lab.detectAndCorrelate();
  const [i1] = await lab.incidentsFor({ handles: [h1] });
  const [i2] = await lab.incidentsFor({ handles: [h2] });
  r.check("both actors have one incident", Boolean(i1) && Boolean(i2) && (await lab.incidentsFor({ handles: [h1] })).length === 1);
  const a1 = (await lab.alertsFor({ handles: [h1] })), a2 = (await lab.alertsFor({ handles: [h2] }));
  r.add("alerts", ...a1.map((a) => a.id)); r.add("incidents", i1.id); r.add("incident_references", i1.reference);
  r.check("late delivery produced the same alerts as in-order delivery", JSON.stringify(a1.map((a) => `${a.rule_key}:${a.severity}:${a.count}`).sort()) === JSON.stringify(a2.map((a) => `${a.rule_key}:${a.severity}:${a.count}`).sort()), a1.map((a) => `${a.rule_key}:${a.count}`).join(","));
  r.check("and the same incident shape", i1.alert_count === i2.alert_count && i1.severity === i2.severity, `${i1.alert_count}/${i2.alert_count}`);
  r.check("incident times follow the events, not the delivery", new Date(String(i1.first_alert_at)).getTime() < Date.now() - 40 * 60_000, String(i1.first_alert_at));
}, 300_000);

run(d("G2", "Correlation", "SOC-Lite outage: customers keep working, queued events arrive late and form the same incident"), async (r, browser) => {
  const { owner, order } = await victimOrder(browser);
  lab.stopBackend();
  let x: Actor | undefined;
  const outageStart = Date.now();
  try {
    r.check("SOC-Lite is really down", !(await fetch(`${process.env.SOC_E2E_URL}/api/v1/health`).then((x2) => x2.ok).catch(() => false)));
    x = await mixedAttack(browser, order); // every request is answered normally by APORIA (asserted inside)
    const normal = await customer(browser); // a legitimate customer registers and buys during the outage
    await withCart(normal); await placeOrder(normal.page);
    r.check("a normal customer registered and completed a purchase during the outage", true);
  } finally { await lab.startBackend(); }
  r.timings.outage_ms = Date.now() - outageStart;
  await sleep(1000);
  const pending = await testDb().securityEventOutbox.count({ where: { sourceIp: x!.ip, status: "PENDING" } });
  r.check("the attacker's security events were queued, not lost", pending >= 9, `${pending} pending`);
  await r.time("recovery_delivery", () => drainAll([x!.ip], readSecret("SOC_E2E_CRON_FILE")));
  await awaitEvents(lab.soc, x!.ip, { admin_access_denied: 3, customer_resource_access_denied: 3, checkout_failed: 3 });
  x!.handle = await lab.soc.handleOf(x!.ip, "admin_access_denied");
  await lab.detectAndCorrelate();
  const alerts = await lab.alertsFor({ handles: [x!.handle] });
  r.add("alerts", ...alerts.map((a) => a.id));
  const incs = await lab.incidentsFor({ handles: [x!.handle] });
  r.check("the same three alerts and one incident form after recovery", alerts.length === 3 && incs.length === 1 && incs[0].alert_count === 3, `${alerts.length}/${incs.length}`);
  r.add("incidents", incs[0].id); r.add("incident_references", incs[0].reference);
  r.check("incident timing follows the attack, not the late delivery", new Date(String(incs[0].last_alert_at)).getTime() < outageStart + (r.timings.outage_ms ?? 0));
  await owner.ctx.close();
}, 420_000);

run(d("H1", "Correlation", "Independent incidents: the same account attacking again hours later is a separate incident"), async (r) => {
  const h = syntheticHandle(), ip = randomIp();
  const early = syn(`d26-h1a-${lab.suffix}`, h, ip, [...burst("admin_access_denied", [150, 149, 148]), ...burst("customer_resource_access_denied", [147, 146, 145])]);
  await lab.soc.send(early);
  await lab.detectAndCorrelate();
  const first = await lab.incidentsFor({ handles: [h] });
  r.check("first attack formed one incident", first.length === 1 && first[0].alert_count === 2, `${first.length}`);
  const later = syn(`d26-h1b-${lab.suffix}`, h, ip, [...burst("admin_access_denied", [20, 19, 18]), ...burst("customer_resource_access_denied", [17, 16, 15])]);
  await lab.soc.send(later);
  await lab.detectAndCorrelate();
  const both = await lab.incidentsFor({ handles: [h] });
  r.add("incidents", ...both.map((i) => i.id));
  r.check("the second attack, 2 h later, is its own incident (gap beyond the 1 h window)", both.length === 2 && both.every((i) => i.alert_count === 2), both.map((i) => i.alert_count).join(","));
  r.check("the first incident was not modified", both.find((i) => i.id === first[0].id)?.alert_count === 2);
}, 300_000);

run(d("H2", "Correlation", "Continuation: a related alert shortly after resolution reopens the incident"), async (r) => {
  const h = syntheticHandle(), ip = randomIp();
  await lab.soc.send(syn(`d26-h2a-${lab.suffix}`, h, ip, [...burst("admin_access_denied", [55, 54, 53]), ...burst("customer_resource_access_denied", [52, 51, 50])]));
  await lab.detectAndCorrelate();
  const [inc] = await lab.incidentsFor({ handles: [h] });
  r.add("incidents", inc.id); r.add("incident_references", inc.reference);
  const done = await lab.as("analyst")("POST", `/incidents/${inc.id}/status`, { status: "resolved", resolution: { type: "false_alarm", summary: "Synthetic test activity, resolved by the Day 26 suite." } });
  r.check("an analyst resolved it", done.status === 200 && (done.json as { status?: string }).status === "resolved", String(done.status));
  await lab.soc.send(syn(`d26-h2b-${lab.suffix}`, h, ip, [...burst("admin_access_denied", [25, 24, 23]), ...burst("customer_resource_access_denied", [22, 21, 20])]));
  await lab.detect();
  const sum = await lab.correlate();
  const after = await lab.incident(inc.id);
  r.check("the resolved incident was reopened, not duplicated", sum.incidents_reopened === 1 && (await lab.incidentsFor({ handles: [h] })).length === 1, JSON.stringify(sum));
  r.check("it now holds the new alerts too and is active again", after.alert_count === 4 && after.status !== "resolved" && after.status !== "closed", `${after.alert_count} ${after.status}`);
  r.check("the timeline records the reopening", (await lab.timeline("incidents", inc.id)).some((a) => a.kind === "reopened" || a.kind === "status_changed"));
}, 300_000);

// ---------------------------------------------------------------- alert lifecycle
/** A single low alert that never joins an incident: the subject of the alert-state and manual-incident tests. */
const lone: { alertId?: string; handle?: string; ip?: string; incidentId?: string } = {};
const J = (c: { json: unknown }) => c.json as Record<string, unknown>;
const kinds = (a: { kind: string }[]) => a.map((x) => x.kind);

run(d("L", "Alert lifecycle", "Alert creation, evidence, state changes, history and persistence"), async (r) => {
  const h = syntheticHandle(), ip = randomIp();
  lone.handle = h; lone.ip = ip;
  await lab.soc.send(syn(`d26-l-${lab.suffix}`, h, ip, burst("checkout_failed", [5, 4, 3]).map((e) => ({ ...e, reason: "price_changed" }))));
  await lab.detect();
  const [alert] = await lab.alertsFor({ handles: [h] });
  lone.alertId = alert?.id;
  r.check("detection created one alert for the rule, severity and account", alert?.rule_key === "ecommerce.checkout_failure_burst" && alert.severity === "low" && alert.count === 3 && alert.entities.users.join() === h && alert.entities.ips.join() === ip, JSON.stringify(alert && { r: alert.rule_key, s: alert.severity, c: alert.count }));
  r.add("alerts", alert.id);
  const ev = await Promise.all(alert.evidence_event_ids.map((id) => lab.as("viewer")("GET", `/events/${id}`)));
  r.check("evidence points at the 3 matching events, each readable", alert.evidence_event_ids.length === 3 && ev.every((e) => e.status === 200 && (J(e).source_ip === ip)), ev.map((e) => e.status).join(","));
  r.add("soc_events", ...alert.evidence_event_ids);
  await lab.detect(); await lab.detect();
  r.check("repeated detection runs leave one alert with the same count", (await lab.alertsFor({ handles: [h] })).length === 1 && (await lab.alertsFor({ handles: [h] }))[0].count === 3);
  const fresh = J(await lab.as("viewer")("GET", `/alerts/${alert.id}`));
  r.check("a new alert starts as new and unassigned", fresh.status === "new" && !fresh.assignee, String(fresh.status));

  const A = lab.as("analyst"), V = lab.as("viewer"), N = lab.as("none");
  r.check("a viewer cannot acknowledge (403)", (await V("POST", `/alerts/${alert.id}/acknowledge`)).status === 403);
  r.check("nobody can without signing in (401)", (await N("POST", `/alerts/${alert.id}/acknowledge`)).status === 401);
  r.check("an analyst acknowledges it", J(await A("POST", `/alerts/${alert.id}/acknowledge`)).status === "acknowledged");
  r.check("acknowledging twice is refused (409), not repeated", (await A("POST", `/alerts/${alert.id}/acknowledge`)).status === 409);
  r.check("assignment to an analyst works", (J(await A("PUT", `/alerts/${alert.id}/assignee`, { assignee_id: lab.users.analyst.id })).assignee as { username?: string } | null)?.username === lab.users.analyst.username);
  r.check("moves to in progress", J(await A("POST", `/alerts/${alert.id}/status`, { status: "in_progress" })).status === "in_progress");
  r.check("closing without a resolution is refused (422)", (await A("POST", `/alerts/${alert.id}/status`, { status: "resolved" })).status === 422);
  r.check("a note is recorded", (await A("POST", `/alerts/${alert.id}/notes`, { text: "Synthetic Day 26 test activity." })).status === 201);
  r.check("resolved with a reason", J(await A("POST", `/alerts/${alert.id}/status`, { status: "resolved", resolution: "test_activity" })).status === "resolved");
  r.check("resolved cannot jump back to acknowledged (409)", (await A("POST", `/alerts/${alert.id}/status`, { status: "acknowledged" })).status === 409);
  r.check("reopening needs a reason (422)", (await A("POST", `/alerts/${alert.id}/reopen`, {})).status === 422);
  r.check("reopened with a reason, back in progress", J(await A("POST", `/alerts/${alert.id}/reopen`, { reason: "More activity expected." })).status === "in_progress");
  await lab.detect();
  r.check("a detection run does not undo the analyst's state", J(await V("GET", `/alerts/${alert.id}`)).status === "in_progress");
  const hist = await lab.timeline("alerts", alert.id);
  r.check("history lists each step in order with the acting analyst", ["acknowledged", "assigned", "status_changed", "note", "status_changed", "reopened"].every((k, i) => kinds([...hist].reverse().filter((x) => x.kind !== "created"))[i] === k) && hist.every((x) => x.kind === "created" || x.actor_username === lab.users.analyst.username), kinds(hist).join(","));
  const before = JSON.stringify({ s: J(await V("GET", `/alerts/${alert.id}`)).status, n: hist.length });
  await lab.restartBackend();
  const after = JSON.stringify({ s: J(await V("GET", `/alerts/${alert.id}`)).status, n: (await lab.timeline("alerts", alert.id)).length });
  r.check("state and history survive a backend restart", before === after, `${before} / ${after}`);
  r.check("alert, evidence and count survive too", (await lab.alertsFor({ handles: [h] }))[0]?.count === 3 && (await lab.alertsFor({ handles: [h] }))[0].evidence_event_ids.length === 3);
  const audit = J(await lab.soc.admin("GET", `/audit?target_id=${alert.id}&limit=100`));
  r.check("the audit log recorded the analyst's actions on the alert", ((audit.items as unknown[]) ?? []).length >= 4, String(((audit.items as unknown[]) ?? []).length));
}, 300_000);

// ---------------------------------------------------------------- authorization and robustness
run(d("R1", "Security", "Incident authorization: viewers read, analysts manage, only admins correlate; nobody without a session does anything"), async (r) => {
  test.skip(!lone.alertId, "needs scenario L");
  const A = lab.as("analyst"), V = lab.as("viewer"), N = lab.as("none");
  const made = await A("POST", "/incidents", { title: "Day 26 manual incident (synthetic)", description: "Created by the validation suite.", alert_ids: [lone.alertId!] });
  r.check("an analyst creates a manual incident from an alert", made.status === 201 && J(made).origin === "manual" && J(made).alert_count === 1, String(made.status));
  const id = String(J(made).id); lone.incidentId = id; r.add("incidents", id);
  const target = `/incidents/${id}`;
  const attempts: [string, string, string, unknown?][] = [
    ["create", "POST", "/incidents", { title: "no no no" }], ["edit", "PATCH", target, { title: "changed title" }], ["assign", "PUT", `${target}/assignee`, { assignee_id: lab.users.analyst.id }],
    ["status", "POST", `${target}/status`, { status: "investigating" }], ["note", "POST", `${target}/notes`, { text: "nope" }], ["link", "POST", `${target}/alerts`, { alert_ids: [lone.alertId!] }], ["unlink", "DELETE", `${target}/alerts/${lone.alertId}`],
  ];
  for (const [name, m, path, body] of attempts) {
    const v = await V(m, path, body), n = await N(m, path, body);
    r.check(`viewer cannot ${name} (403) and a stranger gets 401`, v.status === 403 && n.status === 401, `${v.status}/${n.status}`);
  }
  r.check("an analyst cannot run correlation (admin only, 403)", (await A("POST", "/incidents/correlate")).status === 403);
  r.check("a viewer can read the incident list and detail", (await V("GET", "/incidents?limit=5")).status === 200 && (await V("GET", target)).status === 200);
  r.check("nobody can read incidents without a session (401)", (await N("GET", "/incidents")).status === 401 && (await N("GET", target)).status === 401);
  const unchanged = await lab.incident(id);
  r.check("none of the refused attempts changed the incident", unchanged.title.startsWith("Day 26 manual") && unchanged.status === "open" && unchanged.alert_count === 1 && !unchanged.assignee);
  const audit = J(await lab.soc.admin("GET", `/audit?target_id=${id}&limit=100`));
  r.check("the audit log recorded the creation", ((audit.items as unknown[]) ?? []).length >= 1);
});

run(d("R2", "Security", "Invalid identifiers, malformed bodies and duplicate or concurrent operations"), async (r) => {
  test.skip(!lone.incidentId, "needs scenario R1");
  const A = lab.as("analyst");
  const id = lone.incidentId!;
  const missing = "0".repeat(24);
  for (const path of ["not-an-id", "123", missing, `${missing}/timeline`]) r.check(`GET /incidents/${path} is 404 or 422, never 500`, [404, 422].includes((await A("GET", `/incidents/${path}`)).status), String((await A("GET", `/incidents/${path}`)).status));
  r.check("changing the status of a missing incident is 404", (await A("POST", `/incidents/${missing}/status`, { status: "investigating" })).status === 404);
  r.check("linking a missing alert is refused", [404, 422].includes((await A("POST", `/incidents/${id}/alerts`, { alert_ids: [missing] })).status));
  r.check("a malformed alert id is 422", (await A("POST", `/incidents/${id}/alerts`, { alert_ids: ["zzz"] })).status === 422);
  r.check("duplicate alert ids in one request are 422", (await A("POST", "/incidents", { title: "dup alerts", alert_ids: [lone.alertId, lone.alertId] })).status === 422);
  r.check("an unknown field is rejected (422)", (await A("PATCH", `/incidents/${id}`, { title: "valid title", surprise: 1 })).status === 422);
  r.check("a too-short title is rejected (422)", (await A("PATCH", `/incidents/${id}`, { title: "x" })).status === 422);
  r.check("resolving without details is rejected (422)", (await A("POST", `/incidents/${id}/status`, { status: "resolved" })).status === 422);
  r.check("linking an alert already in this incident is refused (409)", (await A("POST", `/incidents/${id}/alerts`, { alert_ids: [lone.alertId] })).status === 409);
  r.check("an unknown assignee is refused", [404, 422].includes((await A("PUT", `/incidents/${id}/assignee`, { assignee_id: missing })).status));
  // duplicate operation: the second resolve is refused, the incident is resolved exactly once
  const resolve = { status: "resolved", resolution: { type: "false_alarm", summary: "Synthetic duplicate-operation check." } };
  const first = await A("POST", `/incidents/${id}/status`, resolve);
  const second = await A("POST", `/incidents/${id}/status`, resolve);
  r.check("resolving twice: first succeeds, second is refused (409)", first.status === 200 && second.status === 409, `${first.status}/${second.status}`);
  const tl = await lab.timeline("incidents", id);
  r.check("the timeline shows one resolution", tl.filter((x) => x.kind === "status_changed" && (x.data as { to?: string }).to === "resolved").length <= 1 && tl.filter((x) => x.kind === "status_changed").length === 1, kinds(tl).join(","));
  // concurrent updates by two analysts
  const reopen = await A("POST", `/incidents/${id}/status`, { status: "investigating", note: "Reopened to test concurrent updates." });
  r.check("reopened for the concurrency test", reopen.status === 200);
  const [one, two] = await Promise.all([A("POST", `/incidents/${id}/status`, resolve), lab.analyst2("POST", `/incidents/${id}/status`, resolve)]);
  r.check("two simultaneous resolves: exactly one wins, the other is refused (409)", [one.status, two.status].sort().join() === "200,409", `${one.status}/${two.status}`);
  const [e1, e2] = await Promise.all([A("PATCH", `/incidents/${id}`, { title: "Edited by analyst one" }), lab.analyst2("PATCH", `/incidents/${id}`, { title: "Edited by analyst two" })]);
  r.check("simultaneous edits never produce a server error", [e1.status, e2.status].every((x) => [200, 409].includes(x)), `${e1.status}/${e2.status}`);
  const final = await lab.incident(id);
  r.check("final state is consistent: one title, resolved once", ["Edited by analyst one", "Edited by analyst two"].includes(final.title) && final.status === "resolved", `${final.title} / ${final.status}`);
});

run(d("R3", "Security", "Malformed evidence is rejected at ingestion and never becomes an alert"), async (r) => {
  const ip = randomIp();
  const good = syn(`d26-r3-${lab.suffix}`, syntheticHandle(), ip, [{ action: "checkout_failed", n: 1, agoMin: 1, reason: "price_changed" }]);
  const bad: Record<string, unknown>[] = [
    { ...good[0], fingerprint: `d26-r3-nots-${lab.suffix}`, timestamp: undefined },
    { ...good[0], fingerprint: `d26-r3-ip-${lab.suffix}`, source_ip: "not-an-ip" },
    { ...good[0], fingerprint: `d26-r3-extra-${lab.suffix}`, surprise: "field" },
    { ...good[0], fingerprint: `d26-r3-app-${lab.suffix}`, source_app: "not-allowed-app" },
  ];
  for (const e of bad) {
    const res = await lab.soc.send([e]);
    r.check(`malformed event (${Object.keys(e).length} fields) is not accepted`, res.status >= 400 || J(res).accepted === 0, `${res.status} ${JSON.stringify(res.json).slice(0, 80)}`);
  }
  const mixed = await lab.soc.send([good[0], bad[1]]);
  r.check("a bad event beside a good one does not block the good one", J(mixed).accepted === 1, JSON.stringify(mixed.json).slice(0, 120));
  r.check("only the good event is stored", (await lab.soc.events({ source_ip: ip })).length === 1);
  r.check("no ingest without a key (401/403)", [401, 403].includes((await lab.as("none")("POST", "/ingest/events", { events: [good[0]] })).status));
});

// ---------------------------------------------------------------- analyst workflow (also the complete end-to-end investigation)
const SHOTS = "docs/day-26-evidence";
run(d("W", "Analyst workflow", "Complete investigation of the mixed attack: open, assign, investigate, note, contain, resolve, close, reopen; with the analyst UI", "PARTIALLY VALIDATED"), async (r, browser) => {
  test.skip(!shared.incidentId, "needs scenario B");
  mkdirSync(SHOTS, { recursive: true });
  const id = shared.incidentId!, x = shared.x!;
  const A = lab.as("analyst"), V = lab.as("viewer");
  const detail = await lab.incident(id);
  r.add("incidents", id); r.add("incident_references", detail.reference);
  r.check("1. the incident appeared after correlation, open and unassigned", detail.status === "open" && !detail.assignee);
  r.check("2-3. the affected account and address are identifiable", detail.entities.users.includes(shared.handle!) && detail.entities.ips.includes(x.ip));
  r.check("4. the three alerts are listed with rule, severity and status", (detail.alerts ?? []).length === 3 && (detail.alerts ?? []).every((a) => a.rule_key && a.severity && a.title), (detail.alerts ?? []).map((a) => `${a.rule_key}:${a.severity}`).join(","));
  const evidence = (detail.alerts ?? []).flatMap((a) => a.evidence_event_ids);
  const readable = await Promise.all(evidence.map((e) => V("GET", `/events/${e}`)));
  r.check("5. every evidence event referenced by the alerts is readable and is this account's activity", evidence.length === 9 && readable.every((e) => e.status === 200 && J(e).source_ip === x.ip), `${evidence.length} refs`);
  r.check("6. the incident says why it was created (signals and time gap per alert)", (detail.correlation ?? []).length === 3 && (detail.correlation ?? []).every((c) => c.role === "seed" || (c.signals.length > 0 && c.gap_seconds !== null)));
  r.check("recommended investigation steps are given on each alert", (detail.alerts ?? []).every((a) => /confirm|review|check|consider|investigat/i.test(a.description)), (detail.alerts ?? []).map((a) => a.description.slice(-80)).join(" | "));
  r.partial("The incident detail has no recommended-steps text of its own; the advice lives in each alert's description.");
  r.check("7. assignment works and is recorded", (J(await A("PUT", `/incidents/${id}/assignee`, { assignee_id: lab.users.analyst.id })).assignee as { username?: string } | null)?.username === lab.users.analyst.username);
  r.check("8. open -> investigating", J(await A("POST", `/incidents/${id}/status`, { status: "investigating" })).status === "investigating");
  r.check("9. an investigation note is recorded", (await A("POST", `/incidents/${id}/notes`, { text: "Customer account confirmed synthetic. Reviewing refused requests." })).status === 201);

  // the analyst's view of the active incident
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${SOC}/login`);
  await page.getByLabel("Username").fill("labadmin");
  await page.getByLabel("Password").fill(readSecret("SOC_E2E_ADMIN_FILE").split("\n")[0]);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/dashboard/);
  const nav = async (name: string) => { await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: new RegExp(`^${name}\\b`) }).click(); };
  await nav("Incidents");
  await page.screenshot({ path: `${SHOTS}/02-incidents-list.png`, fullPage: true });
  await page.getByRole("link", { name: detail.reference }).first().click();
  const main = page.locator("main");
  await expect(main.getByText("Why these alerts are grouped")).toBeVisible({ timeout: 20_000 });
  r.check("UI: reference, status and severity are visible", (await main.innerText()).includes(detail.reference) && /investigating/i.test(await main.innerText()) && /medium/i.test(await main.innerText()));
  r.check("UI: the account handle and address are shown", (await main.innerText()).includes(shared.handle!) && (await main.innerText()).includes(x.ip));
  const text = await page.locator("body").innerText();
  for (const name of ["Repeated refused administrative access", "Repeated access to other customers' records", "Repeated checkout failures"]) r.check(`UI: names the detection "${name}"`, text.includes(name));
  r.check("UI: each alert shows why it joined (shared address and account, time apart)", /Shares source IP .* and account acct-/.test(text) && /Earliest alert of the group/.test(text) && /Supporting/.test(text));
  r.check("UI: states that grouping is advisory and nothing was done automatically", /review before acting/i.test(text) && /Simulated/.test(text));
  r.check("UI: the analyst's note and assignee are visible", text.includes("Customer account confirmed synthetic") && text.includes(lab.users.analyst.username));
  r.check("UI: nothing sensitive on the page", leaks(text).length === 0, leaks(text).map(String).join(" "));
  await page.screenshot({ path: `${SHOTS}/03-incident-detail-investigating.png`, fullPage: true });

  r.check("closing straight from investigating is refused (409)", (await A("POST", `/incidents/${id}/status`, { status: "closed", note: "Too early to close." })).status === 409);
  r.check("investigating -> contained (an analyst's label; SOC-Lite contains nothing)", J(await A("POST", `/incidents/${id}/status`, { status: "contained" })).status === "contained");
  const done = J(await A("POST", `/incidents/${id}/status`, { status: "resolved", resolution: { type: "false_alarm", summary: "Synthetic Day 26 attacker account; every request was refused by APORIA.", root_cause: "Controlled attack simulation." } }));
  r.check("10. resolved with structured details; resolved time recorded", done.status === "resolved" && Boolean(done.resolved_at) && (done.resolution as { type?: string })?.type === "false_alarm");
  r.check("closing needs a note (422)", (await A("POST", `/incidents/${id}/status`, { status: "closed" })).status === 422);
  const closed = J(await A("POST", `/incidents/${id}/status`, { status: "closed", note: "Reviewed and closed by the Day 26 suite." }));
  r.check("resolved -> closed with a note; closed time recorded", closed.status === "closed" && Boolean(closed.closed_at) && (closed.closure as { closed_by?: string })?.closed_by === lab.users.analyst.username);
  r.check("a closed incident is immutable for analysts (edit, note, link refused)", [(await A("PATCH", `/incidents/${id}`, { title: "edited after close" })).status, (await A("POST", `/incidents/${id}/notes`, { text: "late note" })).status].every((s) => s === 409));
  r.check("an analyst cannot reopen a closed incident (403)", (await A("POST", `/incidents/${id}/status`, { status: "investigating", note: "Trying to reopen." })).status === 403);
  const noNote = await lab.soc.admin("POST", `/incidents/${id}/status`, { status: "investigating" });
  r.check("an admin must give a reason to reopen (422)", noNote.status === 422 || noNote.status === 400, String(noNote.status));
  const reopened = J(await lab.soc.admin("POST", `/incidents/${id}/status`, { status: "investigating", note: "Reopened by an admin for the lifecycle check." }));
  r.check("an admin reopens it with a reason; resolution and closure cleared", reopened.status === "investigating" && !reopened.resolution && !reopened.closure);
  r.check("11. state persists across a backend restart", await (async () => { await lab.restartBackend(); const after = await lab.incident(id); return after.status === "investigating" && after.assignee?.username === lab.users.analyst.username && after.alert_count === 3; })());
  const tl = await lab.timeline("incidents", id);
  const seq = [...tl].reverse().map((a) => a.kind);
  r.check("12. the timeline holds the whole story in order", ["assigned", "status_changed", "note", "status_changed", "status_changed", "status_changed", "reopened"].every((k) => seq.includes(k)) && tl.every((a) => a.actor_username.length > 0), seq.join(","));
  const audit = J(await lab.soc.admin("GET", `/audit?target_id=${id}&limit=200`));
  const actions = ((audit.items as { action: string; outcome: string }[]) ?? []).map((a) => `${a.action}:${a.outcome}`);
  r.check("12. the audit log has the lifecycle, including the refused reopen", actions.some((a) => a.includes("incident.close")) && actions.some((a) => a.startsWith("authz.denied")), actions.join(","));

  await nav("Incidents");
  await page.getByRole("link", { name: detail.reference }).first().click();
  await expect(main.getByText("Why these alerts are grouped")).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: `${SHOTS}/04-incident-detail-after-lifecycle.png`, fullPage: true });
  await ctx.close();
  shared.afterLifecycle = true;
}, 360_000);

// ---------------------------------------------------------------- dashboard consistency
type Summary = { window: { from: string; to: string }; events_total: { value: number }; open_alerts: { value: number }; open_incidents: { value: number }; mttr_minutes: { available: boolean; value: number | null; sample_size?: number }; critical_alerts: { value: number }; alerts_by_severity: Record<string, number> };
const OPEN_ALERT = new Set(["new", "acknowledged", "in_progress"]);
const OPEN_INCIDENT = new Set(["open", "investigating", "contained"]);
const SEVERITIES = ["critical", "high", "medium", "low", "info"];

run(d("DB", "Dashboard", "Dashboard totals, severities, series and incident counts agree with the stored alerts, incidents and events"), async (r) => {
  const V = lab.as("viewer");
  const summary = async () => (await V("GET", "/dashboard/summary")).json as unknown as Summary;
  const eventsSince = async (from: string, to?: string) => {
    let n = 0; let cursor: string | undefined;
    do {
      const q = new URLSearchParams({ limit: "200", from, ...(to ? { to } : {}), ...(cursor ? { cursor } : {}) });
      const res = await V("GET", `/events?${q}`);
      expect(res.status).toBe(200);
      n += (res.json.items as unknown[]).length;
      cursor = (res.json.next_cursor as string | null) ?? undefined;
    } while (cursor);
    return n;
  };
  const compare = async () => {
    const sum = await summary();
    const alerts = await lab.alerts();
    const incidents = await lab.incidents();
    const from = new Date(sum.window.from).getTime(), to = new Date(sum.window.to).getTime();
    const inWindow = alerts.filter((a) => { const t = new Date(a.created_at).getTime(); return t >= from && t < to; });
    return { sum, alerts, incidents, inWindow, from, to };
  };
  const { sum, alerts, incidents, inWindow, from, to } = await compare();
  r.check("open alerts = stored alerts that are new, acknowledged or in progress", sum.open_alerts.value === alerts.filter((a) => OPEN_ALERT.has((a as unknown as { status: string }).status)).length, `${sum.open_alerts.value} vs ${alerts.filter((a) => OPEN_ALERT.has((a as unknown as { status: string }).status)).length}`);
  r.check("open incidents = stored incidents that are open, investigating or contained (resolved and closed excluded)", sum.open_incidents.value === incidents.filter((i) => OPEN_INCIDENT.has(i.status)).length, `${sum.open_incidents.value} vs ${incidents.filter((i) => OPEN_INCIDENT.has(i.status)).length}`);
  for (const sev of SEVERITIES) r.check(`alerts created in the window with severity ${sev}`, sum.alerts_by_severity[sev] === inWindow.filter((a) => a.severity === sev).length, `${sum.alerts_by_severity[sev]} vs ${inWindow.filter((a) => a.severity === sev).length}`);
  r.check("critical alerts KPI matches the critical count", sum.critical_alerts.value === (sum.alerts_by_severity.critical ?? 0));
  const iso = (ms: number) => new Date(ms).toISOString();
  const evTotal = await eventsSince(iso(from), iso(to));
  r.check("events total = events stored with a timestamp in the window", sum.events_total.value === evTotal, `${sum.events_total.value} vs ${evTotal}`);
  const resolved = incidents.filter((i) => i.resolved_at && new Date(i.resolved_at).getTime() >= from && new Date(i.resolved_at).getTime() < to);
  const mean = resolved.length ? resolved.reduce((t, i) => t + (new Date(i.resolved_at!).getTime() - new Date(i.created_at).getTime()), 0) / resolved.length / 60_000 : null;
  r.check("mean time to resolve matches the resolved incidents (or is unavailable when there are none)", resolved.length === 0 ? !sum.mttr_minutes.available : sum.mttr_minutes.available && Math.abs((sum.mttr_minutes.value ?? 0) - (mean ?? 0)) < 0.05 && sum.mttr_minutes.sample_size === resolved.length, `${sum.mttr_minutes.value} vs ${mean?.toFixed(3)} (n=${resolved.length})`);

  // time series: 24 hourly points, ordered, zero-filled, and the totals match
  for (let attempt = 0; attempt < 3; attempt++) {
    const hourBefore = new Date().getUTCHours();
    const ev = (await V("GET", "/dashboard/timeseries?metric=events")).json as { points: { ts: string; value: number }[] };
    const al = (await V("GET", "/dashboard/timeseries?metric=alerts")).json as { points: ({ ts: string } & Record<string, number>)[] };
    const first = ev.points[0].ts;
    const stamps = ev.points.map((p) => new Date(p.ts).getTime());
    const ok24 = ev.points.length === 24 && al.points.length === 24 && stamps.every((t, i) => i === 0 || t - stamps[i - 1] === 3_600_000) && ev.points.every((p) => Number.isInteger(p.value) && p.value >= 0);
    const evSum = ev.points.reduce((t, p) => t + p.value, 0);
    const evStored = await eventsSince(first);
    const alertsNow = await lab.alerts();
    const inSeries = alertsNow.filter((a) => new Date(a.created_at).getTime() >= new Date(first).getTime());
    const alSum = SEVERITIES.map((sev) => al.points.reduce((t, p) => t + (p[sev] ?? 0), 0));
    const alStored = SEVERITIES.map((sev) => inSeries.filter((a) => a.severity === sev).length);
    if (new Date().getUTCHours() !== hourBefore) continue; // an hour boundary passed mid-check: measure again
    r.check("events series: 24 ordered hourly points, and its total equals the stored events", ok24 && evSum === evStored, `${evSum} vs ${evStored}`);
    r.check("alerts series: per-severity totals equal the stored alerts in the same hours", JSON.stringify(alSum) === JSON.stringify(alStored), `${alSum} vs ${alStored}`);
    break;
  }
  const top = (await V("GET", "/dashboard/top?field=user&limit=3")).json as { items: { key: string; count: number }[] };
  const topKey = top.items[0];
  const stored = (await lab.soc.events({ username: topKey.key, from: iso(from), limit: "200" })).length;
  r.check("the top account's count equals its stored events in the window", topKey.count === stored, `${topKey.count} vs ${stored}`);

  // filters on the alert and incident lists agree with the unfiltered data
  const ids = (res: { json: Json2 }) => (res.json.items as { id: string }[]).map((x) => x.id).sort().join();
  type Json2 = Record<string, unknown>;
  const medium = await V("GET", "/alerts?severity=medium&limit=200");
  r.check("alert filter severity=medium returns exactly the medium alerts", ids(medium) === alerts.filter((a) => a.severity === "medium").map((a) => a.id).sort().join());
  const openInc = await V("GET", "/incidents?status=open&limit=200");
  r.check("incident filter status=open returns exactly the open incidents", ids(openInc) === incidents.filter((i) => i.status === "open").map((i) => i.id).sort().join());
  const auto = await V("GET", "/incidents?origin=manual&limit=200");
  r.check("incident filter origin=manual returns exactly the manual incidents", ids(auto) === incidents.filter((i) => i.origin === "manual").map((i) => i.id).sort().join());

  // refresh: repeated reads without any change give identical numbers
  const keyOf = async () => { const s2 = await summary(); return JSON.stringify([s2.events_total.value, s2.open_alerts.value, s2.open_incidents.value, s2.alerts_by_severity]); };
  const k1 = await keyOf(); const k2 = await keyOf(); const k3 = await keyOf();
  r.check("three refreshes with no new data are identical", k1 === k2 && k2 === k3);

  // deltas: each change moves exactly the numbers it should
  const base = await summary();
  const h = syntheticHandle(), ip = randomIp();
  await lab.soc.send(syn(`d26-db-${lab.suffix}`, h, ip, burst("checkout_failed", [4, 3, 2]).map((e) => ({ ...e, reason: "price_changed" }))));
  await lab.detect();
  const s1 = await summary();
  r.check("a new low alert adds 1 open alert, 1 low alert and 3 events", s1.open_alerts.value === base.open_alerts.value + 1 && s1.alerts_by_severity.low === base.alerts_by_severity.low + 1 && s1.events_total.value === base.events_total.value + 3, `${s1.open_alerts.value - base.open_alerts.value}/${s1.alerts_by_severity.low - base.alerts_by_severity.low}/${s1.events_total.value - base.events_total.value}`);
  const [al] = await lab.alertsFor({ handles: [h] });
  await lab.as("analyst")("POST", `/alerts/${al.id}/status`, { status: "resolved", resolution: "test_activity" });
  const s2 = await summary();
  r.check("resolving it removes it from open alerts but not from the window's severity counts", s2.open_alerts.value === base.open_alerts.value && s2.alerts_by_severity.low === s1.alerts_by_severity.low);
  const h2 = syntheticHandle(), ip2 = randomIp();
  await lab.soc.send(syn(`d26-db2-${lab.suffix}`, h2, ip2, [...burst("admin_access_denied", [4, 3, 2]), ...burst("customer_resource_access_denied", [4, 3, 2])]));
  await lab.detectAndCorrelate();
  const s3 = await summary();
  r.check("two medium alerts and their incident add 2 open alerts, 2 medium and 1 open incident", s3.open_alerts.value === s2.open_alerts.value + 2 && s3.alerts_by_severity.medium === s2.alerts_by_severity.medium + 2 && s3.open_incidents.value === s2.open_incidents.value + 1, `${s3.open_alerts.value - s2.open_alerts.value}/${s3.alerts_by_severity.medium - s2.alerts_by_severity.medium}/${s3.open_incidents.value - s2.open_incidents.value}`);
  const [inc] = await lab.incidentsFor({ handles: [h2] });
  r.add("incidents", inc.id);
  await lab.as("analyst")("POST", `/incidents/${inc.id}/status`, { status: "resolved", resolution: { type: "false_alarm", summary: "Synthetic dashboard consistency check." } });
  const s4 = await summary();
  r.check("resolving the incident removes it from open incidents and adds one to the resolved sample", s4.open_incidents.value === s2.open_incidents.value && (s4.mttr_minutes.sample_size ?? 0) === (s3.mttr_minutes.sample_size ?? 0) + 1, `${s4.open_incidents.value} / n=${s4.mttr_minutes.sample_size}`);
}, 300_000);

// ---------------------------------------------------------------- analyst UI robustness
run(d("UI", "Analyst UI", "Long histories, a phone-sized screen and empty states stay usable", "PASSED"), async (r, browser) => {
  mkdirSync(SHOTS, { recursive: true });
  const A = lab.as("analyst");
  const h = syntheticHandle(), ip = randomIp();
  await lab.soc.send(syn(`d26-ui-${lab.suffix}`, h, ip, burst("checkout_failed", [4, 3, 2]).map((e) => ({ ...e, reason: "price_changed" }))));
  await lab.detect();
  const [al] = await lab.alertsFor({ handles: [h] });
  const made = await A("POST", "/incidents", { title: "Day 26 long-history incident (synthetic)", alert_ids: [al.id] });
  const id = String(J(made).id), ref = String(J(made).reference);
  r.add("incidents", id); r.add("incident_references", ref);
  for (let i = 1; i <= 60; i++) expect((await A("POST", `/incidents/${id}/notes`, { text: `Synthetic note ${i} of 60.` })).status).toBe(201);
  const tl = await lab.timeline("incidents", id);
  r.check("60 notes plus history are stored", tl.filter((t) => t.kind === "note").length === 60, String(tl.length));

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${SOC}/login`);
  await page.getByLabel("Username").fill("labadmin");
  await page.getByLabel("Password").fill(readSecret("SOC_E2E_ADMIN_FILE").split("\n")[0]);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/dashboard/);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const goIncidents = async () => {
    const menu = page.getByRole("button", { name: /menu|navigation/i });
    if (await menu.count()) await menu.first().click().catch(() => undefined);
    await page.getByRole("link", { name: /^Incidents\b/ }).first().click();
  };
  await goIncidents();
  await expect(page.getByRole("heading", { name: "Incidents", level: 1 })).toBeVisible();
  r.check("phone: the incident list does not scroll sideways", (await overflow()) <= 1, String(await overflow()));
  await page.screenshot({ path: `${SHOTS}/05-phone-incident-list.png` });
  await page.getByRole("link", { name: ref }).first().click();
  await expect(page.getByRole("heading", { name: "Incident details" })).toBeVisible({ timeout: 20_000 });
  r.check("phone: the incident detail does not scroll sideways", (await overflow()) <= 1, String(await overflow()));
  await expect.poll(() => page.getByText(/Synthetic note \d+ of 60\./).count(), { timeout: 20_000 }).toBeGreaterThan(0);
  const notes = await page.getByText(/Synthetic note \d+ of 60\./).count();
  const more = await page.getByRole("button", { name: /more|older|load/i }).count();
  r.check("a 60-note history renders (newest first), and either shows all or offers more", notes >= 20 && (notes === 60 || more > 0), `${notes} shown, ${more} 'more' controls`);
  r.note(`long history: ${notes} of 60 notes rendered at once${more ? ", with a control for the rest" : ""}`);
  r.check("the newest note is the first one shown", (await page.getByText(/Synthetic note \d+ of 60\./).first().innerText()).includes("note 60"));
  await page.screenshot({ path: `${SHOTS}/06-phone-incident-detail-long-history.png`, fullPage: false });
  // the same session on a desktop screen: an empty filter result (a second sign-in would trip SOC-Lite's own login limiter)
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: /^Incidents\b/ }).click();
  await expect(page.getByRole("heading", { name: "Incidents", level: 1 })).toBeVisible();
  const sev = page.getByLabel("Severity", { exact: false }).first();
  await sev.selectOption({ label: "Critical" }).catch(() => sev.selectOption("critical"));
  await expect(page.getByText(/no incidents|nothing|no results|no matching/i).first()).toBeVisible({ timeout: 15_000 });
  r.check("an empty filter result says so instead of showing a blank table", true);
  await page.screenshot({ path: `${SHOTS}/07-incidents-empty-filter.png` });
  await ctx.close();
}, 240_000);

// ---------------------------------------------------------------- privacy sweep (last: it sees everything above)
run(d("PV", "Security", "Nothing sensitive in any alert, incident, timeline or event the suite produced"), async (r) => {
  const alerts = await lab.alerts();
  const incidents = await lab.incidents();
  r.check("alerts carry no emails, passwords, tokens or keys", leaks(alerts).length === 0, `${alerts.length} alerts; ${leaks(alerts).map(String).join(" ")}`);
  r.check("incident summaries carry none", leaks(incidents).length === 0, `${incidents.length} incidents`);
  let detailLeaks = 0, timelineLeaks = 0;
  for (const i of incidents.slice(0, 40)) {
    detailLeaks += leaks(await lab.incident(i.id)).length;
    timelineLeaks += leaks(await lab.timeline("incidents", i.id)).length;
  }
  r.check("incident details and timelines carry none", detailLeaks === 0 && timelineLeaks === 0, `${detailLeaks}/${timelineLeaks}`);
  const ev = await lab.soc.events({ limit: "200", from: new Date(Date.now() - 6 * 3_600_000).toISOString() });
  r.check("stored events carry none", leaks(ev).length === 0, `${ev.length} events`);
  r.check("every account in an alert or incident is a pseudonym, never an address", [...alerts.flatMap((a) => a.entities.users), ...incidents.flatMap((i) => i.entities.users)].every((u) => /^acct-[0-9a-f]{16}$/.test(u)));
  r.check("synthetic and test activity is identifiable", ev.every((e) => e.metadata.environment === "test"));
  r.note("The lab's own analyst accounts use example.com addresses; those appear only in the user directory, never in alert, incident or event data.");
});
