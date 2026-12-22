import { defineConfig } from "@playwright/test";

/**
 * Day 42: smoke tests against a deployed Vercel preview (tests/preview). Run: `PREVIEW_URL=https://... pnpm test:preview`.
 * VERCEL_AUTOMATION_BYPASS_SECRET (shell env only, never committed or printed) is sent as the protection-bypass header.
 * No web server is started and no database is touched.
 */
const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
export default defineConfig({
  testDir: "./tests/preview",
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: "list",
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    baseURL: process.env.PREVIEW_URL,
    channel: "chromium", // the "new headless" browser, which (unlike the headless shell) can deliver CSP reports
    extraHTTPHeaders: secret ? { "x-vercel-protection-bypass": secret } : {},
  },
});
