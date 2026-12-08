import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { SessionUser } from "@/lib/auth/session";

/** Append an audit record inside the caller's transaction, so a change and its record commit together. */
export function writeAudit(
  tx: Prisma.TransactionClient,
  actor: Pick<SessionUser, "id" | "email">,
  action: string,
  entity: string,
  entityId: string | null,
  detail?: Prisma.InputJsonValue,
) {
  return tx.auditLog.create({ data: { actorId: actor.id, actorEmail: actor.email, action, entity, entityId, detail } });
}
