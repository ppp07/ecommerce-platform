import { cleanupTestData, testDb } from "./db";

/** After the whole run: remove every test account and its data (a crashed worker may have left some behind). Skipped without a database. */
export default async function globalTeardown() {
  if (process.env.PW_NO_SERVER) return; // `unit` / `build` projects never touch a database
  try {
    process.loadEnvFile(".env.local");
  } catch {
    /* env may come from CI */
  }
  if (!process.env.DATABASE_URL) return;
  await cleanupTestData({ all: true });
  await testDb().$disconnect();
}
