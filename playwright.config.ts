import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

export default defineConfig({
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "on-first-retry" },
  // Tests run against the production build, the same artefact Vercel serves.
  // PW_DB_ONLY: the database project talks to Postgres directly and needs no web server.
  webServer: process.env.PW_DB_ONLY
    ? undefined
    : {
        command: `pnpm build && pnpm start -p ${PORT}`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: !process.env.CI,
        timeout: 240_000,
      },
  projects: [
    { name: "desktop", testDir: "./tests/e2e", use: { ...devices["Desktop Chrome"], } },
    { name: "mobile", testDir: "./tests/e2e", use: { ...devices["Pixel 7"], } },
    // Database-backed catalogue tests: `pnpm test:db` (Neon dev branch only; skipped without DATABASE_URL).
    { name: "db", testDir: "./tests/db" },
  ],
});
