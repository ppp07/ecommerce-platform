import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { can, isRole, isStaffRole, type Permission, type Role } from "@/lib/permissions";
import { getAuth } from "./server";

/**
 * Server-side session and authorization helpers: the ONLY authority for "who is this and what may
 * they do". `proxy.ts` is just an optimistic redirect; every protected page, layout, Server Action
 * and Route Handler must call one of these.
 */
export type SessionUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: Role;
  phone: string | null;
  marketingConsent: boolean;
};

export class AuthError extends Error {
  constructor(public readonly code: "UNAUTHENTICATED" | "UNVERIFIED" | "FORBIDDEN") {
    super(code);
  }
}

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) return null;
  const u = session.user as Record<string, unknown>;
  return {
    id: String(u.id),
    name: String(u.name),
    email: String(u.email),
    emailVerified: u.emailVerified === true,
    role: isRole(u.role) ? u.role : "CUSTOMER",
    phone: typeof u.phone === "string" ? u.phone : null,
    marketingConsent: u.marketingConsent === true,
  };
});

/* ---- Pages and layouts: redirect or 404 ---- */

export async function requireUser(next = "/account"): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}

export async function requireVerifiedUser(next = "/checkout"): Promise<SessionUser> {
  const user = await requireUser(next);
  if (!user.emailVerified) redirect(`/verify-email?next=${encodeURIComponent(next)}`);
  return user;
}

/** Admin area pages: anonymous visitors go to the admin sign-in; signed-in non-staff get a 404. */
export async function requirePermissionPage(permission: Permission): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/admin/login");
  if (!can(user.role, permission)) notFound();
  return user;
}

export async function requireStaffPage(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/admin/login");
  if (!isStaffRole(user.role)) notFound();
  return user;
}

/* ---- Server Actions and Route Handlers: throw AuthError, never redirect ---- */

export async function assertUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("UNAUTHENTICATED");
  return user;
}

export async function assertVerifiedUser(): Promise<SessionUser> {
  const user = await assertUser();
  if (!user.emailVerified) throw new AuthError("UNVERIFIED");
  return user;
}

export async function assertPermission(permission: Permission): Promise<SessionUser> {
  const user = await assertUser();
  if (!can(user.role, permission)) throw new AuthError("FORBIDDEN");
  return user;
}
