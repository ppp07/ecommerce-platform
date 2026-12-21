import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { can, isRole, isStaffRole, type Permission, type Role } from "@/lib/permissions";
import { reportSecurityEvent, requestContext } from "@/lib/soc/emit";
import { getDb } from "@/lib/db";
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
  // headers() FIRST: it makes the calling route dynamic, so `next build` never tries to prerender a private page (and
  // never constructs the auth instance, which needs the database and secrets). Do not reorder.
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const u = session.user as Record<string, unknown>;
  // Disabled (or any status we do not recognise) means signed out, on every page, Server Action and Route Handler.
  // Sessions are deleted when an account is disabled; this also covers one created in the instant before that and
  // removes it, so a disabled account never keeps a usable cookie.
  if (u.status !== "ACTIVE") {
    if (u.status === "DISABLED") await getDb().session.deleteMany({ where: { userId: String(u.id) } }).catch(() => undefined);
    return null;
  }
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

/**
 * Authorization-failure reporting. A layout and its page both authorize, so one denied request would report twice:
 * the per-request cache keeps it to one event per (kind, user). Fail-open and never awaited by callers' logic.
 */
const reported = cache(() => new Set<string>());
async function reportDenied(kind: "admin_access_denied" | "admin_action_denied", user: SessionUser | null, extra: { permission?: string; reason: string }) {
  try {
    const key = `${kind}|${user?.id ?? "anon"}`;
    const seen = reported();
    if (seen.has(key)) return;
    seen.add(key);
    const ctx = await requestContext();
    await reportSecurityEvent(kind, { ctx, userId: user?.id, attemptedEmail: user?.email, reason: extra.reason, meta: { role: user?.role, permission: extra.permission } });
  } catch {
    // never affect the authorization decision
  }
}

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
  if (!can(user.role, permission)) {
    await reportDenied("admin_access_denied", user, { reason: "forbidden", permission });
    notFound();
  }
  return user;
}

export async function requireStaffPage(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/admin/login");
  if (!isStaffRole(user.role)) {
    await reportDenied("admin_access_denied", user, { reason: "forbidden" });
    notFound();
  }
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
  const user = await getCurrentUser();
  if (!user) {
    await reportDenied("admin_action_denied", null, { reason: "unauthenticated", permission });
    throw new AuthError("UNAUTHENTICATED");
  }
  if (!can(user.role, permission)) {
    await reportDenied("admin_action_denied", user, { reason: "forbidden", permission });
    throw new AuthError("FORBIDDEN");
  }
  return user;
}
