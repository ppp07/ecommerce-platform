import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";

import type { SocEvent } from "../security-events";

/** Durable, bounded queue of security events (table security_event_outbox). Holds redacted wire payloads, never credentials. */
const DEFAULT_MAX_PENDING = 5_000; // beyond this, oldest low-severity events are dropped first (and counted)
export const maxPending = () => Math.min(50_000, Math.max(10, Number.parseInt(process.env.SOC_OUTBOX_MAX_PENDING ?? "", 10) || DEFAULT_MAX_PENDING));
export const MAX_ATTEMPTS = 50;
export const MAX_AGE_MS = 24 * 3_600_000;
const LOCK_MS = 90_000;

export type Claimed = { id: string; payload: SocEvent; attempts: number; createdAt: Date };

export async function enqueue(event: SocEvent): Promise<"queued" | "overflow"> {
  const db = getDb();
  const lowSeverity = event.severity === "info" || event.severity === "low";
  const environment = String(event.metadata.environment ?? "dev");
  const pending = await db.securityEventOutbox.count({ where: { status: "PENDING", environment } });
  if (pending >= maxPending()) {
    if (lowSeverity) return "overflow";
    // Make room by sacrificing the oldest low-severity events: higher severity is kept.
    const victims = await db.securityEventOutbox.findMany({ where: { status: "PENDING", environment, severity: { in: ["info", "low"] } }, orderBy: { createdAt: "asc" }, take: 20, select: { id: true } });
    if (victims.length === 0) return "overflow";
    await db.securityEventOutbox.updateMany({ where: { id: { in: victims.map((v) => v.id) } }, data: { status: "DEAD", lastError: "overflow" } });
  }
  await db.securityEventOutbox.create({
    data: {
      id: event.fingerprint,
      environment: String(event.metadata.environment ?? "dev"),
      action: event.action,
      severity: event.severity,
      sourceIp: event.source_ip,
      subject: typeof event.metadata.username === "string" ? event.metadata.username : null,
      payload: event as unknown as Prisma.InputJsonValue,
    },
  });
  return "queued";
}

/**
 * Atomically takes up to `limit` due events of ONE environment. SKIP LOCKED means concurrent flushers never take the
 * same row; the environment filter stops a process from shipping another environment's events (the dev database is shared).
 */
export async function claim(limit: number, environment: string, now = new Date()): Promise<Claimed[]> {
  const lockUntil = new Date(now.getTime() + LOCK_MS);
  const rows = await getDb().$queryRaw<Claimed[]>(Prisma.sql`
    UPDATE "security_event_outbox" SET "lockedUntil" = ${lockUntil}
    WHERE "id" IN (
      SELECT "id" FROM "security_event_outbox"
      WHERE "status" = 'PENDING' AND "environment" = ${environment} AND "nextAttemptAt" <= ${now} AND ("lockedUntil" IS NULL OR "lockedUntil" < ${now})
      ORDER BY "createdAt" ASC LIMIT ${limit} FOR UPDATE SKIP LOCKED)
    RETURNING "id", "payload", "attempts", "createdAt"`);
  return rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

export const markSent = (ids: string[]) =>
  ids.length === 0 ? Promise.resolve() : getDb().securityEventOutbox.updateMany({ where: { id: { in: ids } }, data: { status: "SENT", sentAt: new Date(), lockedUntil: null, lastError: null } });

export const markDead = (ids: string[], code: string) =>
  ids.length === 0 ? Promise.resolve() : getDb().securityEventOutbox.updateMany({ where: { id: { in: ids } }, data: { status: "DEAD", lastError: code.slice(0, 40), lockedUntil: null } });

/** Puts events back for a later attempt; gives up on those that have been trying too long. */
export async function reschedule(ids: string[], delayMs: number, code: string, now = new Date()): Promise<{ expired: number }> {
  if (ids.length === 0) return { expired: 0 };
  const db = getDb();
  await db.securityEventOutbox.updateMany({
    where: { id: { in: ids }, status: "PENDING" },
    data: { attempts: { increment: 1 }, nextAttemptAt: new Date(now.getTime() + delayMs), lockedUntil: null, lastError: code.slice(0, 40) },
  });
  const expired = await db.securityEventOutbox.updateMany({
    where: { id: { in: ids }, status: "PENDING", OR: [{ attempts: { gte: MAX_ATTEMPTS } }, { createdAt: { lt: new Date(now.getTime() - MAX_AGE_MS) } }] },
    data: { status: "DEAD", lastError: "expired" },
  });
  return { expired: expired.count };
}

export async function prune(now = new Date()) {
  const db = getDb();
  await db.securityEventOutbox.deleteMany({ where: { status: "SENT", sentAt: { lt: new Date(now.getTime() - 24 * 3_600_000) } } });
  await db.securityEventOutbox.deleteMany({ where: { status: "DEAD", createdAt: { lt: new Date(now.getTime() - 7 * 24 * 3_600_000) } } });
}

/** How many events of this kind this account / address produced recently (used for flood control and checkout heuristics). */
export const countRecent = (where: { action: string; subject?: string; sourceIp?: string }, sinceMs: number) =>
  getDb().securityEventOutbox.count({ where: { ...where, createdAt: { gte: new Date(Date.now() - sinceMs) } } });

export async function stats(environment: string) {
  const db = getDb();
  const [groups, oldest, lastSent, lastError] = await Promise.all([
    db.securityEventOutbox.groupBy({ by: ["status"], where: { environment }, _count: { _all: true } }),
    db.securityEventOutbox.findFirst({ where: { status: "PENDING", environment }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    db.securityEventOutbox.findFirst({ where: { status: "SENT", environment }, orderBy: { sentAt: "desc" }, select: { sentAt: true } }),
    db.securityEventOutbox.findFirst({ where: { status: "PENDING", environment, lastError: { not: null } }, orderBy: { createdAt: "desc" }, select: { lastError: true } }),
  ]);
  const n = (s: string) => groups.find((g) => g.status === s)?._count._all ?? 0;
  return {
    pending: n("PENDING"),
    sent: n("SENT"),
    dead: n("DEAD"),
    oldestPendingAgeSeconds: oldest ? Math.round((Date.now() - oldest.createdAt.getTime()) / 1000) : null,
    lastSentAt: lastSent?.sentAt?.toISOString() ?? null,
    lastError: lastError?.lastError ?? null,
  };
}
