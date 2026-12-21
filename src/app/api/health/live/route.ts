import { NextResponse } from "next/server";

export const dynamic = "force-dynamic"; // never pre-rendered or cached: a static 200 would say nothing about the running process

/** Liveness: the process is up and can answer. Deliberately touches no dependency. */
export function GET() {
  return NextResponse.json({ status: "ok" }, { headers: { "cache-control": "no-store" } });
}
