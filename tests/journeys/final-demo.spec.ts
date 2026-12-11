import { mkdirSync, writeFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { cleanupTestData } from "../helpers/db";
import { api, readSecret, SOC } from "../helpers/soc-real";
import { awaitEvents, customer, mixedAttack, placeOrder, victimOrder, withCart, wrongPasswords } from "../incident-lifecycle/actions";
import { Lab, leaks } from "../incident-lifecycle/lab";

/**
 * Day 27: the final demonstration against a FRESH isolated SOC-Lite (scripts/soc-lab/stack.sh) and the real storefront.
 * One reproducible mixed attack becomes one incident, which is investigated through the real analyst UI. Screenshots go
 * to docs/final-evidence. Run: PW_FINAL_DEMO=1 pnpm exec playwright test --project=journeys final-demo
 * Reuses the Day 25/26 helpers; every account, address and product is synthetic and removed afterwards.
 */
test.skip(!process.env.PW_FINAL_DEMO, "run with PW_FINAL_DEMO=1 against the throwaway SOC-Lite stack");
test.describe.configure({ mode: "serial" });

const SHOTS = "docs/final-evidence";
mkdirSync(SHOTS, { recursive: true });
const lab = new Lab();
const log: Record<string, unknown> = {};
const s: { ip?: string; handle?: string; bystanderHandle?: string; bystanderIp?: string; incidentId?: string; ref?: string; alertIds?: string[] } = {};

test.beforeAll(async () => { await lab.init(); });
test.afterAll(async () => {
  writeFileSync(`${SHOTS}/demo-results.json`, `${JSON.stringify(log, null, 2)}\n`);
  await cleanupTestData();
});

/** Full-length capture without the sticky sidebar overlapping: size the viewport to the content, then restore it. */
const shot = async (page: Page, path: string) => {
  const before = page.viewportSize() ?? { width: 1440, height: 900 };
  const h = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight));
  await page.setViewportSize({ width: before.width, height: Math.min(Math.max(h, before.height), 2600) });
  await page.waitForTimeout(250);
  await page.screenshot({ path });
  await page.setViewportSize(before);
};
const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: new RegExp(`^${name}\\b`) }).click();

test("1. Integration: wrong key refused, right key accepted, a real storefront event is stored without personal data", async ({ browser }) => {
  test.setTimeout(180_000);
  const bad = await api("POST", "/ingest/events", { events: [] }, { "x-api-key": `wrong-${Date.now()}-not-a-real-key` });
  const none = await api("POST", "/ingest/events", { events: [] });
  expect([401, 403]).toContain(bad.status);
  expect([401, 403]).toContain(none.status);
  const a = await customer(browser);
  s.bystanderIp = a.ip;
  await a.page.goto("/");
  await a.page.screenshot({ path: `${SHOTS}/01-aporia-storefront.png` });
  const codes = await wrongPasswords(a.ctx, a.email, 1, "typo");
  expect(codes).toEqual([401]);
  await lab.soc.waitForEvents({ source_ip: a.ip, action: "login" }, 1);
  const stored = await lab.soc.events({ source_ip: a.ip });
  expect(stored.length).toBeGreaterThanOrEqual(2);
  expect(stored.every((e) => e.source_app === "aporia-web")).toBe(true);
  expect(leaks(stored), "no email, password or token in stored events").toEqual([]);
  s.bystanderHandle = String(stored.find((e) => e.action === "login")!.metadata.username);
  expect(s.bystanderHandle).toMatch(/^acct-[0-9a-f]{16}$/);
  log.integration = { wrong_key_status: bad.status, missing_key_status: none.status, stored_actions: stored.map((e) => e.action).sort(), handle_format: "acct-<16 hex>" };
  await a.ctx.close();
});

test("2. Mixed attack by one account becomes one incident; a bystander is not pulled in", async ({ browser }) => {
  test.setTimeout(300_000);
  const { owner, order } = await victimOrder(browser);
  const x = await mixedAttack(browser, order);
  s.ip = x.ip;
  // a legitimate shopper on another address buys something normally
  const shopper = await customer(browser);
  await withCart(shopper);
  await placeOrder(shopper.page);
  await awaitEvents(lab.soc, x.ip, { admin_access_denied: 3, customer_resource_access_denied: 3, checkout_failed: 3 });
  s.handle = await lab.soc.handleOf(x.ip, "admin_access_denied");
  const det = await lab.detect();
  const alerts = await lab.alertsFor({ handles: [s.handle] });
  expect(alerts.map((a) => a.rule_key).sort()).toEqual(["ecommerce.admin_access_abuse", "ecommerce.checkout_failure_burst", "ecommerce.resource_access_probing"]);
  s.alertIds = alerts.map((a) => a.id);
  expect(await lab.alertsFor({ handles: [s.bystanderHandle!] }), "bystander typo raises no alert").toEqual([]);
  expect(await lab.alertsFor({ ips: [shopper.ip] }), "normal shopper raises no alert").toEqual([]);
  const sum = await lab.correlate();
  expect(sum.errors).toBe(0);
  const inc = await lab.incidentsFor({ handles: [s.handle] });
  expect(inc).toHaveLength(1);
  const detail = await lab.incident(inc[0].id);
  s.incidentId = detail.id;
  s.ref = detail.reference;
  expect(detail.alert_count).toBe(3);
  expect(detail.entities.users).toEqual([s.handle]);
  expect(detail.entities.ips).toEqual([x.ip]);
  expect(await lab.incidentsFor({ handles: [s.bystanderHandle!] })).toEqual([]);
  log.mixed_attack = { detection_run: det, alerts: alerts.map((a) => ({ id: a.id, rule: a.rule_key, severity: a.severity, count: a.count })), correlation: sum, incident: { id: detail.id, reference: detail.reference, alerts: detail.alert_count, severity: detail.severity, status: detail.status } };
  await Promise.all([owner.ctx.close(), x.ctx.close(), shopper.ctx.close()]);
});

test("3. Analyst UI: events, alerts, alert detail, incident investigation and the whole lifecycle", async ({ page }) => {
  test.skip(!s.incidentId, "needs scenario 2");
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${SOC}/login`);
  await page.getByLabel("Username").fill(process.env.SOC_E2E_ADMIN_USER ?? "labadmin");
  await page.getByLabel("Password").fill(readSecret("SOC_E2E_ADMIN_FILE").split("\n")[0]);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/dashboard/);
  const main = page.locator("main");

  await nav(page, "Events");
  await expect(page.getByText("aporia-web").first()).toBeVisible({ timeout: 30_000 });
  await expect(main.getByText(/admin_access_denied|customer_resource_access_denied|checkout_failed/).first()).toBeVisible();
  await shot(page, `${SHOTS}/02-soc-lite-events-feed.png`);

  await nav(page, "Alerts");
  await expect(page.getByText("ecommerce.admin_access_abuse").first()).toBeVisible({ timeout: 30_000 });
  await shot(page, `${SHOTS}/03-alerts.png`);
  await page.getByRole("row").filter({ hasText: "ecommerce.admin_access_abuse" }).first().getByRole("link").first().click();
  await expect(page).toHaveURL(/\/alerts\/[0-9a-f]+/);
  await expect(main.getByText(s.handle!).first(), "pseudonymous handle shown").toBeVisible();
  await shot(page, `${SHOTS}/04-alert-detail.png`);
  await page.getByRole("button", { name: "Acknowledge" }).click();
  await expect(page.getByText("Alert acknowledged.")).toBeVisible();
  const acked = await lab.soc.admin("GET", `/alerts/${s.alertIds![0]}`);
  const anyAcked = await Promise.all(s.alertIds!.map((id) => lab.soc.admin("GET", `/alerts/${id}`)));
  expect(anyAcked.some((r) => r.json.status === "acknowledged"), `acknowledged via UI (${acked.status})`).toBe(true);
  const alertText = await page.locator("body").innerText();
  expect(leaks(alertText), "alert page free of emails, passwords, tokens").toEqual([]);

  await nav(page, "Incidents");
  await expect(page.getByRole("link", { name: s.ref! }).first()).toBeVisible({ timeout: 20_000 });
  await shot(page, `${SHOTS}/05-incident-list.png`);
  await page.getByRole("link", { name: s.ref! }).first().click();
  await expect(main.getByText("Why these alerts are grouped")).toBeVisible({ timeout: 20_000 });
  const detailText = await main.innerText();
  expect(detailText).toContain(s.handle!);
  expect(detailText).toContain(s.ip!);
  expect(leaks(detailText)).toEqual([]);

  // assign, note, investigate, contain
  await page.getByLabel("Assignee").selectOption({ label: "labadmin (admin)" });
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(page.getByText("Assignment updated.")).toBeVisible();
  await page.getByLabel("Add a note").fill("Synthetic attacker account (final demo). Reviewing refused admin, order and checkout requests.");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByText("Note added.")).toBeVisible();
  // Observed once in a while: after a rapid status change the submit button can stay "busy" (the incident timeline refetch is
  // cancelled by the next invalidation, HTTP 499) although the server finished. A person would reopen the page; so does this
  // test, and it counts the occurrence in demo-results.json so it is reported, not hidden.
  const settle = async () => {
    try { await expect(page.locator('main button[aria-busy="true"]')).toHaveCount(0, { timeout: 10_000 }); } catch {
      log.ui_stuck_busy_button_reopened_page = (Number(log.ui_stuck_busy_button_reopened_page) || 0) + 1;
      await nav(page, "Incidents");
      await page.getByRole("link", { name: s.ref! }).first().click();
      await expect(main.getByText("Why these alerts are grouped")).toBeVisible({ timeout: 20_000 });
    }
  };
  const step = async (status: string, expected: string) => {
    await page.getByLabel("Change status").selectOption(status);
    return expected;
  };
  await step("investigating", "investigating");
  await page.getByRole("button", { name: "Update status" }).click();
  await expect.poll(async () => (await lab.incident(s.incidentId!)).status).toBe("investigating");
  await expect(page.getByLabel("Change status")).toHaveValue("");
  await settle();
  await shot(page, `${SHOTS}/06-incident-detail-investigating.png`);
  await step("contained", "contained");
  await page.getByRole("button", { name: "Update status" }).click();
  await expect.poll(async () => (await lab.incident(s.incidentId!)).status).toBe("contained");
  await expect(page.getByLabel("Change status")).toHaveValue("");
  await settle();

  // resolve with structured details, then close with a note
  await step("resolved", "resolved");
  await page.getByLabel("Resolution type").selectOption({ index: 1 });
  await page.getByLabel("What happened and what was done").fill("Controlled demo attack by a synthetic account; every request was refused by APORIA. No action needed.");
  await page.getByRole("button", { name: "Resolve incident" }).click();
  await expect.poll(async () => (await lab.incident(s.incidentId!)).status).toBe("resolved");
  await expect(page.getByLabel("Change status")).toHaveValue("");
  await settle();
  await step("closed", "closed");
  await page.getByLabel(/Closure note/).fill("Reviewed during the final demonstration.");
  await page.getByRole("button", { name: "Close incident" }).click();
  await expect.poll(async () => (await lab.incident(s.incidentId!)).status).toBe("closed");
  await expect(page.getByLabel("Change status")).toHaveValue("");
  await settle();
  await shot(page, `${SHOTS}/07-incident-lifecycle-closed.png`);
  // an admin may reopen with a reason
  await step("investigating", "investigating");
  await page.getByLabel(/Reason \(required\)/).fill("Reopened to show that closure is reversible by an admin.");
  await page.getByRole("button", { name: "Reopen" }).click();
  await expect.poll(async () => (await lab.incident(s.incidentId!)).status).toBe("investigating");
  await expect(page.getByLabel("Change status")).toHaveValue("");
  await settle();
  await shot(page, `${SHOTS}/08-incident-reopened-timeline.png`);

  // persistence: backend restart, then the same state through the UI's API
  await lab.restartBackend();
  const after = await lab.incident(s.incidentId!);
  expect(after.status).toBe("investigating");
  expect(after.alert_count).toBe(3);
  const tl = (await lab.timeline("incidents", s.incidentId!)).map((a) => a.kind);
  for (const k of ["assigned", "note", "status_changed", "reopened"]) expect(tl, `timeline has ${k}`).toContain(k);
  const audit = await lab.soc.admin("GET", `/audit?target_id=${s.incidentId}&limit=200`);
  expect(audit.status).toBe(200);
  expect((audit.json.items as unknown[]).length).toBeGreaterThanOrEqual(6);
  log.lifecycle = { driven_through: "real SOC-Lite UI", timeline_kinds: [...new Set(tl)], audit_entries: (audit.json.items as unknown[]).length, final_status_after_backend_restart: after.status };
});

test("4. Dashboard, rules, filters and phone layout agree with the API", async ({ browser }) => {
  test.skip(!s.incidentId, "needs scenario 2");
  test.setTimeout(240_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${SOC}/login`);
  await page.getByLabel("Username").fill(process.env.SOC_E2E_ADMIN_USER ?? "labadmin");
  await page.getByLabel("Password").fill(readSecret("SOC_E2E_ADMIN_FILE").split("\n")[0]);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/dashboard/);
  const summary = await lab.soc.admin("GET", "/dashboard/summary");
  expect(summary.status).toBe(200);
  const alerts = await lab.alerts();
  const incidents = await lab.incidents();
  const events = await lab.soc.events({ from: new Date(Date.now() - 86_400_000).toISOString() });
  log.dashboard = { summary: summary.json, alerts_via_api: alerts.length, incidents_via_api: incidents.length, events_via_api: events.length };
  expect(alerts).toHaveLength(3);
  expect(incidents).toHaveLength(1);
  // the seed events of this fresh stack are exclusively APORIA's
  expect(new Set(events.map((e) => e.source_app))).toEqual(new Set(["aporia-web", "aporia-admin"].filter((a) => events.some((e) => e.source_app === a))));
  await expect(page.locator("main")).toContainText(/alerts?/i, { timeout: 30_000 });
  await shot(page, `${SHOTS}/09-dashboard.png`);

  await nav(page, "Rules");
  await expect(page.getByText("ecommerce.checkout_failure_burst").first()).toBeVisible({ timeout: 20_000 });
  for (const k of ["ecommerce.checkout_failure_burst", "ecommerce.checkout_flagged", "ecommerce.inventory_manipulation", "ecommerce.order_transition_abuse", "ecommerce.admin_access_abuse", "ecommerce.resource_access_probing", "ecommerce.auth_rate_limit_abuse"]) await expect(page.getByText(k).first(), k).toBeVisible();
  await shot(page, `${SHOTS}/10-detection-rules.png`);

  await nav(page, "Events");
  await page.getByLabel("Application").fill("no-such-app");
  await page.getByLabel("Application").press("Enter");
  await expect(page.getByText(/no events|nothing|no results|0 events/i).first()).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: `${SHOTS}/11-events-empty-state.png` });
  await page.getByLabel("Application").fill("aporia-web");
  await page.getByLabel("Application").press("Enter");
  await expect(page.getByText("aporia-web").first()).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Time range", { exact: true }).selectOption({ index: 1 });
  await expect(page.getByText("aporia-web").first()).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: `${SHOTS}/12-events-source-and-time-filter.png` });
  await ctx.close();

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await phone.newPage();
  await p.goto(`${SOC}/login`);
  await p.getByLabel("Username").fill(process.env.SOC_E2E_ADMIN_USER ?? "labadmin");
  await p.getByLabel("Password").fill(readSecret("SOC_E2E_ADMIN_FILE").split("\n")[0]);
  await p.getByRole("button", { name: /sign in/i }).click();
  await expect(p).toHaveURL(/dashboard/);
  await p.screenshot({ path: `${SHOTS}/13-phone-dashboard.png` });
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "no horizontal page scroll at 390 px").toBeLessThanOrEqual(1);
  await phone.close();
});
