import type { Prisma } from "@/generated/prisma/client";

/**
 * Disabling and re-enabling accounts. Pure database policy with no Next.js dependency, so it can be tested directly.
 * The caller supplies a transaction (and has already authorized `user:disable`); everything here commits or rolls back
 * together: the status change, the deletion of the account's sessions and the audit record.
 */
export type AccountStatus = "ACTIVE" | "DISABLED";
export const REASON_MAX = 200;

export type StatusChange =
  | { ok: true; changed: boolean; role: string; status: AccountStatus }
  | { ok: false; code: "NOT_FOUND" | "SELF" | "LAST_ADMIN" | "BAD_INPUT"; error: string };

type Row = { id: string; role: string; status: string };

export async function applyAccountStatus(
  tx: Prisma.TransactionClient,
  actor: { id: string; email: string },
  targetId: string,
  status: AccountStatus,
  reason?: string | null,
): Promise<StatusChange> {
  if (status !== "ACTIVE" && status !== "DISABLED") return { ok: false, code: "BAD_INPUT", error: "Unknown status." };
  const note = (reason ?? "").trim().slice(0, REASON_MAX) || null;

  // Lock every ACTIVE administrator and the target, in one ordered statement. Two admins disabling each other, or two
  // admins disabling "the other one", therefore serialize here and the second sees the first's committed result.
  const rows = await tx.$queryRaw<Row[]>`
    SELECT id, role, status FROM users
    WHERE (role = 'ADMIN' AND status = 'ACTIVE') OR id = ${targetId}
    ORDER BY id FOR UPDATE`;
  const target = rows.find((r) => r.id === targetId);
  if (!target) return { ok: false, code: "NOT_FOUND", error: "That account no longer exists." };
  if (target.status === status) return { ok: true, changed: false, role: target.role, status };

  if (status === "DISABLED") {
    if (target.id === actor.id) return { ok: false, code: "SELF", error: "You cannot disable your own account." };
    const activeAdmins = rows.filter((r) => r.role === "ADMIN" && r.status === "ACTIVE").length;
    if (target.role === "ADMIN" && activeAdmins <= 1) {
      return { ok: false, code: "LAST_ADMIN", error: "This is the last active administrator. Another administrator must be active first." };
    }
    await tx.user.update({ where: { id: target.id }, data: { status: "DISABLED", disabledAt: new Date(), disabledReason: note } });
    await tx.session.deleteMany({ where: { userId: target.id } }); // immediate revocation
  } else {
    await tx.user.update({ where: { id: target.id }, data: { status: "ACTIVE", disabledAt: null, disabledReason: null } });
  }
  await tx.auditLog.create({
    data: {
      actorId: actor.id,
      actorEmail: actor.email,
      action: status === "DISABLED" ? "user.disable" : "user.enable",
      entity: "user",
      entityId: target.id,
      detail: { role: target.role, from: target.status, to: status, ...(status === "DISABLED" && note ? { reason: note } : {}) },
    },
  });
  return { ok: true, changed: true, role: target.role, status };
}
