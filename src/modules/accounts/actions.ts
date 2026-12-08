"use server";

import { revalidatePath } from "next/cache";

import { Prisma } from "@/generated/prisma/client";
import { AuthError, assertUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { reportIfForeign } from "@/lib/soc/ownership";
import { MAX_ADDRESSES, addressSchema, profileSchema } from "./schemas";

/**
 * Profile and address Server Actions. Every query is scoped by the SESSION user id, never by an id from the
 * form alone, so another customer's address can neither be read, changed nor deleted (it simply "does not exist").
 */
export type AccountResult = { ok: true; message: string } | { ok: false; error: string; fields?: Record<string, string> };
const fail = (error: string, fields?: Record<string, string>): AccountResult => ({ ok: false, error, fields });
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const flat = (issues: { path: PropertyKey[]; message: string }[]) => {
  const fields: Record<string, string> = {};
  for (const i of issues) fields[String(i.path[0] ?? "form")] ??= i.message;
  return fields;
};

async function user() {
  try {
    return await assertUser();
  } catch (e) {
    if (e instanceof AuthError) return null;
    throw e;
  }
}
const signIn = fail("Sign in again to continue.");

export async function updateProfile(_prev: AccountResult | null, fd: FormData): Promise<AccountResult> {
  const u = await user();
  if (!u) return signIn;
  const parsed = profileSchema.safeParse({ name: str(fd, "name"), phone: str(fd, "phone"), marketingConsent: fd.get("marketingConsent") === "on" });
  if (!parsed.success) return fail("Fix the highlighted fields.", flat(parsed.error.issues));
  const { name, phone, marketingConsent } = parsed.data;
  await getDb().user.update({
    where: { id: u.id },
    // role, email and verification are never touched here; consent timestamp only moves when the choice changes.
    data: { name, phone, marketingConsent, ...(marketingConsent !== u.marketingConsent ? { marketingConsentAt: marketingConsent ? new Date() : null } : {}) },
  });
  revalidatePath("/account");
  return { ok: true, message: "Profile saved." };
}

function parseAddress(fd: FormData) {
  return addressSchema.safeParse({
    label: str(fd, "label"), fullName: str(fd, "fullName"), phone: str(fd, "phone"), line1: str(fd, "line1"), line2: str(fd, "line2"),
    landmark: str(fd, "landmark"), city: str(fd, "city"), state: str(fd, "state"), pincode: str(fd, "pincode"), isDefault: fd.get("isDefault") === "on",
  });
}

export async function saveAddress(addressId: string | null, _prev: AccountResult | null, fd: FormData): Promise<AccountResult> {
  const u = await user();
  if (!u) return signIn;
  const parsed = parseAddress(fd);
  if (!parsed.success) return fail("Fix the highlighted fields.", flat(parsed.error.issues));
  const db = getDb();
  try {
    await db.$transaction(async (tx) => {
      const count = await tx.address.count({ where: { userId: u.id } });
      if (addressId) {
        const own = await tx.address.findFirst({ where: { id: addressId, userId: u.id }, select: { id: true, isDefault: true } });
        if (!own) throw new Prisma.PrismaClientKnownRequestError("not found", { code: "P2025", clientVersion: "app" });
        // Keep the default if it already is one; promoting another address unsets the rest first (partial unique index).
        const makeDefault = parsed.data.isDefault || own.isDefault;
        if (makeDefault) await tx.address.updateMany({ where: { userId: u.id, id: { not: own.id } }, data: { isDefault: false } });
        await tx.address.update({ where: { id: own.id }, data: { ...parsed.data, isDefault: makeDefault } });
      } else {
        if (count >= MAX_ADDRESSES) throw new Error("LIMIT");
        const makeDefault = parsed.data.isDefault || count === 0;
        if (makeDefault) await tx.address.updateMany({ where: { userId: u.id }, data: { isDefault: false } });
        await tx.address.create({ data: { ...parsed.data, isDefault: makeDefault, userId: u.id } });
      }
    });
  } catch (e) {
    if (e instanceof Error && e.message === "LIMIT") return fail(`You can save up to ${MAX_ADDRESSES} addresses. Delete one first.`);
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") {
      await reportIfForeign(u, "address", addressId);
      return fail("That address does not exist.");
    }
    throw e;
  }
  revalidatePath("/account/addresses");
  return { ok: true, message: "Address saved." };
}

export async function deleteAddress(addressId: unknown): Promise<AccountResult> {
  const u = await user();
  if (!u) return signIn;
  if (typeof addressId !== "string" || !addressId) return fail("That address does not exist.");
  const db = getDb();
  const removed = await db.$transaction(async (tx) => {
    const own = await tx.address.findFirst({ where: { id: addressId, userId: u.id } });
    if (!own) return false;
    await tx.address.delete({ where: { id: own.id } });
    if (own.isDefault) {
      const next = await tx.address.findFirst({ where: { userId: u.id }, orderBy: { createdAt: "asc" } });
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
    return true;
  });
  if (!removed) {
    await reportIfForeign(u, "address", addressId);
    return fail("That address does not exist.");
  }
  revalidatePath("/account/addresses");
  return { ok: true, message: "Address deleted." };
}

export async function setDefaultAddress(addressId: unknown): Promise<AccountResult> {
  const u = await user();
  if (!u) return signIn;
  if (typeof addressId !== "string" || !addressId) return fail("That address does not exist.");
  const ok = await getDb().$transaction(async (tx) => {
    const own = await tx.address.findFirst({ where: { id: addressId, userId: u.id }, select: { id: true } });
    if (!own) return false;
    await tx.address.updateMany({ where: { userId: u.id, id: { not: own.id } }, data: { isDefault: false } });
    await tx.address.update({ where: { id: own.id }, data: { isDefault: true } });
    return true;
  });
  if (!ok) {
    await reportIfForeign(u, "address", addressId);
    return fail("That address does not exist.");
  }
  revalidatePath("/account/addresses");
  return { ok: true, message: "Default address updated." };
}
