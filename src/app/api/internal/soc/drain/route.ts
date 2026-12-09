import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { flushOutbox } from "@/lib/soc/flush";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Lets a scheduler (for example Vercel Cron, which sends `Authorization: Bearer $CRON_SECRET`) deliver a backlog when
 * no customer traffic is triggering delivery. Disabled (404) unless CRON_SECRET is set. Returns counts only.
 */
async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return new NextResponse(null, { status: 404 });
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const r = await flushOutbox({ batches: 10, force: true });
  return NextResponse.json({ claimed: r.claimed, sent: r.sent, retried: r.retried, dead: r.dead, held: r.held, skipped: r.skipped ?? null }, { headers: { "Cache-Control": "no-store" } });
}
export const GET = handle;
export const POST = handle;
