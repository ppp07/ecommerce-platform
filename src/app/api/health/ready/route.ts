import { NextResponse } from "next/server";

import { getDb, hasDatabase } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { checkReadiness } from "@/lib/health";

export const dynamic = "force-dynamic";

/** Readiness: valid configuration and a reachable database (2 s limit, result cached 5 s). 200 ready, 503 unready. */
export async function GET() {
  const result = await checkReadiness({
    validateEnvironment: () => void getEnv(),
    databaseConfigured: hasDatabase,
    pingDatabase: async () => void (await getDb().$queryRaw`SELECT 1`),
    now: Date.now,
    log: (code) => console.warn(JSON.stringify({ ts: new Date().toISOString(), level: "warn", msg: "health.unready", code })),
  });
  return NextResponse.json(result, { status: result.status === "ready" ? 200 : 503, headers: { "cache-control": "no-store" } });
}
