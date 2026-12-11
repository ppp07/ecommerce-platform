import { mkdirSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { readSecret, SOC } from "../helpers/soc-real";

/**
 * Day 25 analyst experience: what a SOC-Lite analyst actually sees after the simulation. Runs against the isolated
 * stack's real UI (read-only), saves screenshots under docs/day-25-evidence and checks that nothing sensitive is shown.
 * Run after attack-simulation.spec.ts so alerts exist.
 */
test.skip(!process.env.PW_ATTACK_SIM, "run with PW_ATTACK_SIM=1 against the throwaway SOC-Lite stack");
const SHOTS = "docs/day-25-evidence";
mkdirSync(SHOTS, { recursive: true });
const SENSITIVE = [/@[a-z0-9-]+\.(com|example|test)/i, /password/i, /bearer\s/i, /cookie/i, /api[_-]?key/i];

test("analyst can see, read and trust the simulated attacks", async ({ page }) => {
  test.setTimeout(120_000);
  const nav = async (name: string) => { await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: new RegExp(`^${name}\\b`) }).click(); };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${SOC}/login`);
  await page.getByLabel("Username").fill(process.env.SOC_E2E_ADMIN_USER ?? "e2eadmin");
  await page.getByLabel("Password").fill(readSecret("SOC_E2E_ADMIN_FILE").split("\n")[0]);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.screenshot({ path: `${SHOTS}/01-dashboard.png` });

  await nav("Alerts");
  await expect(page.getByText(/ecommerce\.admin_access_abuse/).first()).toBeVisible({ timeout: 30_000 });
  for (const name of ["access.repeated_denied", "ecommerce.admin_access_abuse", "ecommerce.checkout_failure_burst", "ecommerce.resource_access_probing", "ecommerce.inventory_manipulation", "ecommerce.order_transition_abuse", "auth.repeated_failed_login"]) {
    await expect(page.getByText(name).first(), `rule "${name}" listed`).toBeVisible();
  }
  await page.screenshot({ path: `${SHOTS}/02-alerts.png`, fullPage: true });

  // open the admin-access alert and read it like an analyst
  await page.getByRole("row").filter({ hasText: "ecommerce.admin_access_abuse" }).first().getByRole("link").first().click();
  await expect(page).toHaveURL(/\/alerts\/[0-9a-f]+/);
  const body = page.locator("main");
  await expect(body.getByText(/acct-[0-9a-f]{16}/).first(), "pseudonymous handle shown").toBeVisible();
  await expect(body.getByText(/severity/i).first()).toBeVisible();
  await expect(body.getByText(/investigat|review|check|consider/i).first(), "advisory next step shown").toBeVisible();
  await page.screenshot({ path: `${SHOTS}/03-alert-detail.png`, fullPage: true });
  const text = await page.locator("body").innerText();
  for (const re of SENSITIVE) expect(text, `alert page must not show ${re}`).not.toMatch(re);

  await nav("Events");
  await expect(page.getByText("aporia-web").first(), "source app visible").toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: `${SHOTS}/04-events.png`, fullPage: true });
  const events = await page.locator("body").innerText();
  for (const re of SENSITIVE.slice(0, 1)) expect(events).not.toMatch(re);

  await nav("Incidents");
  await expect(page.getByRole("main")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/05-incidents.png`, fullPage: true });

  await nav("Sources");
  await expect(page.getByText(/aporia-test/i).first(), "test traffic is its own labelled source").toBeVisible();
  await page.screenshot({ path: `${SHOTS}/06-sources.png`, fullPage: true });
});
