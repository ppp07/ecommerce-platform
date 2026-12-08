import { defineConfig } from "prisma/config";

import { assertSafeBranch } from "./scripts/db/guard";

// Next.js convention: local secrets live in .env.local. Read in-process, never printed.
try {
  process.loadEnvFile(".env.local");
} catch {
  /* no .env.local (CI, or generate-only): fine */
}

// Any command that touches the database must target an allow-listed Neon branch (default: dev only).
if (process.argv.some((a) => ["migrate", "db"].includes(a))) assertSafeBranch();

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // Migrations use the DIRECT (unpooled) connection; the app uses the pooled DATABASE_URL.
    url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? "postgresql://unset:unset@localhost:5432/unset",
  },
});
