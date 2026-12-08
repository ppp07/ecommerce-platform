import { NextResponse } from "next/server";

import { AuthError, assertPermission } from "@/lib/auth/session";
import { socHealth } from "@/lib/soc/health";

export const dynamic = "force-dynamic";

/** Admin-only (audit:read) status of the SOC-Lite integration: configuration state and queue depth, no secrets. */
export async function GET() {
  try {
    await assertPermission("audit:read");
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.code === "UNAUTHENTICATED" ? "unauthenticated" : "forbidden" }, { status: e.code === "UNAUTHENTICATED" ? 401 : 403, headers: { "Cache-Control": "no-store" } });
    throw e;
  }
  return NextResponse.json(await socHealth(), { headers: { "Cache-Control": "no-store" } });
}
