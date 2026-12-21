import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/lib/env";

// Server-only by convention: imported by the (server-only) repository and by scripts/db. Never import from a client component.
/** True when a database is configured. Without it the catalogue falls back to the static seed data. */
export const hasDatabase = () => Boolean(process.env.DATABASE_URL);

const g = globalThis as unknown as { __aporiaPrisma?: PrismaClient };

/**
 * Singleton Prisma client over the POOLED Neon connection (DATABASE_URL). Survives HMR.
 * LAZY on purpose: importing this module opens nothing, so `next build` never needs a reachable database. The first
 * call (a request, never the build) creates the client; the pool connects on first query.
 */
export function getDb(): PrismaClient {
  if (!g.__aporiaPrisma) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set.");
    g.__aporiaPrisma = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: getEnv().database.poolMax }) });
  }
  return g.__aporiaPrisma;
}
