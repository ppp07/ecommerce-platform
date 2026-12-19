import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import type { Prisma } from "../../src/generated/prisma/client";
import { applyAccountStatus, REASON_MAX } from "../../src/modules/admin/account-status";
import { isLocalDatabase } from "../../scripts/db/guard";
import { cleanupTestData, testDb, uniqueEmail } from "../helpers/db";

/**
 * The policy behind disabling accounts, tested directly against Postgres. Most cases run inside a transaction that
 * is always rolled back, so they never change any real account (including a real administrator on a dev branch).
 */
test.afterAll(() => cleanupTestData());

class Rollback extends Error {}
/**
 * Everything here reasons about "the set of active administrators", which is global. One advisory lock, held until the
 * transaction ends, makes these tests take turns across workers, so a test that commits administrators (the race test)
 * can never be seen by a rolled-back test running at the same moment.
 */
const ADMIN_SET_LOCK = 7_381_001;
const takeTurn = (tx: Prisma.TransactionClient) => tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADMIN_SET_LOCK})`;

async function rolledBack<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  let out!: T;
  try {
    await testDb().$transaction(async (tx) => {
      await takeTurn(tx);
      out = await fn(tx);
      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
  return out;
}

type Role = "CUSTOMER" | "STAFF" | "ADMIN";
const make = (tx: Prisma.TransactionClient, role: Role) =>
  tx.user.create({ data: { id: randomUUID(), name: "Status Test", email: uniqueEmail("as"), emailVerified: true, role, privacyAcceptedAt: new Date() } });
const addSession = (tx: Prisma.TransactionClient, userId: string) =>
  tx.session.create({ data: { id: randomUUID(), token: randomUUID(), userId, expiresAt: new Date(Date.now() + 3_600_000) } });
/** Every administrator that is not one of `keep` becomes DISABLED inside the (rolled back) transaction. */
const isolateAdmins = (tx: Prisma.TransactionClient, keep: string[]) =>
  tx.user.updateMany({ where: { role: "ADMIN", status: "ACTIVE", id: { notIn: keep } }, data: { status: "DISABLED", disabledAt: new Date() } });

test.describe("disable and re-enable", () => {
  test("disabling ends every session of that account only, records an audit entry, and re-enabling clears the markers", async () => {
    await rolledBack(async (tx) => {
      const admin = await make(tx, "ADMIN");
      const target = await make(tx, "CUSTOMER");
      const other = await make(tx, "CUSTOMER");
      await addSession(tx, target.id);
      await addSession(tx, target.id);
      await addSession(tx, other.id);

      const off = await applyAccountStatus(tx, admin, target.id, "DISABLED", "  repeated chargebacks  ");
      expect(off).toMatchObject({ ok: true, changed: true, role: "CUSTOMER", status: "DISABLED" });
      expect(await tx.session.count({ where: { userId: target.id } })).toBe(0);
      expect(await tx.session.count({ where: { userId: other.id } }), "other accounts keep their sessions").toBe(1);
      const row = await tx.user.findUniqueOrThrow({ where: { id: target.id } });
      expect(row).toMatchObject({ status: "DISABLED", disabledReason: "repeated chargebacks" });
      expect(row.disabledAt).toBeInstanceOf(Date);
      const audit = await tx.auditLog.findFirstOrThrow({ where: { action: "user.disable", entityId: target.id } });
      expect(audit).toMatchObject({ actorId: admin.id, actorEmail: admin.email, entity: "user" });
      expect(audit.detail).toEqual({ role: "CUSTOMER", from: "ACTIVE", to: "DISABLED", reason: "repeated chargebacks" });

      const on = await applyAccountStatus(tx, admin, target.id, "ACTIVE");
      expect(on).toMatchObject({ ok: true, changed: true, status: "ACTIVE" });
      expect(await tx.user.findUniqueOrThrow({ where: { id: target.id } })).toMatchObject({ status: "ACTIVE", disabledAt: null, disabledReason: null });
      expect(await tx.session.count({ where: { userId: target.id } }), "re-enabling does not resurrect sessions").toBe(0);
      expect(await tx.auditLog.count({ where: { action: "user.enable", entityId: target.id } })).toBe(1);
    });
  });

  test("repeating a change is a no-op with no second audit entry; unknown or invalid input is refused", async () => {
    await rolledBack(async (tx) => {
      const admin = await make(tx, "ADMIN");
      const target = await make(tx, "STAFF");
      expect(await applyAccountStatus(tx, admin, target.id, "ACTIVE")).toMatchObject({ ok: true, changed: false });
      await applyAccountStatus(tx, admin, target.id, "DISABLED");
      expect(await applyAccountStatus(tx, admin, target.id, "DISABLED")).toMatchObject({ ok: true, changed: false });
      expect(await tx.auditLog.count({ where: { action: "user.disable", entityId: target.id } })).toBe(1);
      expect(await applyAccountStatus(tx, admin, randomUUID(), "DISABLED")).toMatchObject({ ok: false, code: "NOT_FOUND" });
      expect(await applyAccountStatus(tx, admin, target.id, "BANNED" as never)).toMatchObject({ ok: false, code: "BAD_INPUT" });
    });
  });

  test("the audit note is trimmed, capped at the limit, and a blank note is stored as nothing", async () => {
    await rolledBack(async (tx) => {
      const admin = await make(tx, "ADMIN");
      const a = await make(tx, "CUSTOMER");
      const b = await make(tx, "CUSTOMER");
      await applyAccountStatus(tx, admin, a.id, "DISABLED", "x".repeat(REASON_MAX + 80));
      expect((await tx.user.findUniqueOrThrow({ where: { id: a.id } })).disabledReason).toHaveLength(REASON_MAX);
      await applyAccountStatus(tx, admin, b.id, "DISABLED", "   ");
      expect((await tx.user.findUniqueOrThrow({ where: { id: b.id } })).disabledReason).toBeNull();
    });
  });
});

test.describe("the last administrator", () => {
  test("an administrator cannot disable themselves", async () => {
    await rolledBack(async (tx) => {
      const a = await make(tx, "ADMIN");
      const b = await make(tx, "ADMIN");
      expect(await applyAccountStatus(tx, a, a.id, "DISABLED")).toMatchObject({ ok: false, code: "SELF" });
      expect((await tx.user.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("ACTIVE");
      expect(b.status).toBe("ACTIVE");
    });
  });

  test("the only active administrator cannot be disabled; with a second one active, one of them can, then the other cannot", async () => {
    await rolledBack(async (tx) => {
      const a = await make(tx, "ADMIN");
      const b = await make(tx, "ADMIN");
      const staff = await make(tx, "STAFF"); // any actor: the rule belongs to the data, not to who asks
      await isolateAdmins(tx, [a.id]);
      expect(await applyAccountStatus(tx, staff, a.id, "DISABLED")).toMatchObject({ ok: false, code: "LAST_ADMIN" });
      expect((await tx.user.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("ACTIVE");
      expect(await tx.auditLog.count({ where: { action: "user.disable", entityId: a.id } }), "a refused change leaves no audit entry").toBe(0);

      await tx.user.update({ where: { id: b.id }, data: { status: "ACTIVE", disabledAt: null, disabledReason: null } });
      expect(await applyAccountStatus(tx, a, b.id, "DISABLED")).toMatchObject({ ok: true, changed: true });
      expect(await applyAccountStatus(tx, staff, a.id, "DISABLED")).toMatchObject({ ok: false, code: "LAST_ADMIN" });
    });
  });

  test("a disabled administrator does not count as an active one", async () => {
    await rolledBack(async (tx) => {
      const a = await make(tx, "ADMIN");
      const b = await make(tx, "ADMIN");
      const staff = await make(tx, "STAFF");
      await isolateAdmins(tx, [a.id, b.id]);
      await applyAccountStatus(tx, a, b.id, "DISABLED");
      expect(await applyAccountStatus(tx, staff, a.id, "DISABLED"), "b is disabled, so a is the last active administrator").toMatchObject({ ok: false, code: "LAST_ADMIN" });
      // Re-enabling the disabled one is always allowed and restores the margin.
      expect(await applyAccountStatus(tx, a, b.id, "ACTIVE")).toMatchObject({ ok: true, changed: true });
      expect(await applyAccountStatus(tx, b, a.id, "DISABLED")).toMatchObject({ ok: true, changed: true });
    });
  });

  test("disabling a customer or staff member never depends on the number of administrators", async () => {
    await rolledBack(async (tx) => {
      const a = await make(tx, "ADMIN");
      await isolateAdmins(tx, [a.id]);
      const staff = await make(tx, "STAFF");
      const customer = await make(tx, "CUSTOMER");
      expect(await applyAccountStatus(tx, a, staff.id, "DISABLED")).toMatchObject({ ok: true, changed: true });
      expect(await applyAccountStatus(tx, a, customer.id, "DISABLED")).toMatchObject({ ok: true, changed: true });
    });
  });

  // Needs real commits, so it only runs where no administrator other than this test's own can exist: a throwaway local database.
  test("two administrators disabling each other at the same moment leave exactly one active", async () => {
    test.skip(!isLocalDatabase(), "needs committed rows: runs only against a throwaway local database");
    const db = testDb();
    // Hold the turn lock for the whole test (on its own connection) so no rolled-back test overlaps the committed rows.
    await db.$transaction(async (turn) => {
      await takeTurn(turn);
      const active = await db.user.count({ where: { role: "ADMIN", status: "ACTIVE" } });
      test.skip(active > 0, "an administrator already exists in this database: the race needs a database with none");
      const x = await db.user.create({ data: { id: randomUUID(), name: "Race X", email: uniqueEmail("rx"), emailVerified: true, role: "ADMIN", privacyAcceptedAt: new Date() } });
      const y = await db.user.create({ data: { id: randomUUID(), name: "Race Y", email: uniqueEmail("ry"), emailVerified: true, role: "ADMIN", privacyAcceptedAt: new Date() } });
      for (let round = 0; round < 5; round++) {
        await db.user.updateMany({ where: { id: { in: [x.id, y.id] } }, data: { status: "ACTIVE", disabledAt: null, disabledReason: null } });
        const results = await Promise.all([
          db.$transaction((tx) => applyAccountStatus(tx, x, y.id, "DISABLED")),
          db.$transaction((tx) => applyAccountStatus(tx, y, x.id, "DISABLED")),
        ]);
        expect(results.filter((r) => r.ok), `round ${round}: exactly one change may win`).toHaveLength(1);
        expect(results.filter((r) => !r.ok && r.code === "LAST_ADMIN"), `round ${round}: the other is refused as the last administrator`).toHaveLength(1);
        expect(await db.user.count({ where: { id: { in: [x.id, y.id] }, status: "ACTIVE" } })).toBe(1);
      }
      await db.user.deleteMany({ where: { id: { in: [x.id, y.id] } } });
    }, { timeout: 60_000 });
  });
});

test.describe("database constraints", () => {
  test("an unknown status, or a status that disagrees with its markers, is refused by Postgres itself", async () => {
    const attempts: Array<(tx: Prisma.TransactionClient, id: string) => Promise<unknown>> = [
      (tx, id) => tx.user.update({ where: { id }, data: { status: "BANNED" } }),
      (tx, id) => tx.user.update({ where: { id }, data: { status: "DISABLED" } }), // no disabledAt
      (tx, id) => tx.user.update({ where: { id }, data: { disabledAt: new Date() } }), // ACTIVE with a marker
      (tx, id) => tx.user.update({ where: { id }, data: { disabledReason: "left behind" } }),
    ];
    for (const attempt of attempts) {
      await expect(rolledBack(async (tx) => attempt(tx, (await make(tx, "CUSTOMER")).id))).rejects.toThrow();
    }
  });

  test("new accounts start ACTIVE", async () => {
    await rolledBack(async (tx) => {
      expect(await make(tx, "CUSTOMER")).toMatchObject({ status: "ACTIVE", disabledAt: null, disabledReason: null });
    });
  });
});
