import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
// `pnpm test:soc` points the app at a local receiver (tests/helpers/soc-mock.ts) so security events can be observed on the wire.
const SOC_MOCK_PORT = 18991;

export default defineConfig({
  globalTeardown: "./tests/helpers/global-teardown.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "on-first-retry" },
  // Tests run against the production build, the same artefact Vercel serves.
  // PW_DB_ONLY: the database project talks to Postgres directly and needs no web server.
  // PW_NO_SERVER: the `unit` and `build` projects need neither a web server nor a database (they run with no secrets).
  webServer: process.env.PW_DB_ONLY || process.env.PW_NO_SERVER
    ? undefined
    : {
        // The persisted data cache is cleared so a previous run (e.g. journeys that created temporary products) cannot leak stale catalogue data.
        command: `pnpm build && rm -rf .next/cache/fetch-cache && pnpm start -p ${PORT}`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: !process.env.CI,
        timeout: 240_000,
        // Test-only values. BETTER_AUTH_SECRET here is a throwaway constant, never a real secret.
        env: {
          BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "e2e-only-secret-not-for-production-0123456789abcdef",
          BETTER_AUTH_URL: `http://localhost:${PORT}`,
          EMAIL_OUTBOX: "1", // write emails to .data/outbox instead of sending
          DATABASE_POOL_MAX: "20", // journeys fire bursts of concurrent requests
          ...(process.env.PW_SOC ? { SOC_LITE_URL: `http://127.0.0.1:${SOC_MOCK_PORT}`, SOC_LITE_API_KEY: "test-ingest-key-0123456789abcdef", SOC_LITE_ENV: "test" } : {}),
        },
      },
  projects: [
    { name: "desktop", testDir: "./tests/e2e", use: { ...devices["Desktop Chrome"], } },
    { name: "mobile", testDir: "./tests/e2e", use: { ...devices["Pixel 7"], } },
    // Stateful end-to-end journeys (accounts, admin, cart, checkout). Real database, desktop browser.
    // Assertions may wait longer: every step is a real round trip to a remote database shared by four workers.
    { name: "journeys", testDir: "./tests/journeys", expect: { timeout: 15_000 }, use: { ...devices["Desktop Chrome"] } },
    // Pure logic and build-independence tests: no web server, no database, no credentials. `pnpm test:unit`, `pnpm test:build`.
    { name: "unit", testDir: "./tests/unit" },
    { name: "build", testDir: "./tests/build", timeout: 600_000 },
    // Database-backed catalogue tests: `pnpm test:db` (Neon dev branch only; skipped without DATABASE_URL).
    { name: "db", testDir: "./tests/db" },
  ],
});
