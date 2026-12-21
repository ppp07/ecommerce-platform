/**
 * Roles and permissions. Enforced on the SERVER only (see `lib/auth/session.ts`); the UI merely hides
 * controls a user cannot use. CUSTOMER has no admin permissions at all.
 */
export const ROLES = ["CUSTOMER", "STAFF", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "product:read",
  "product:write", // create and edit
  "product:publish", // publish / unpublish
  "product:archive",
  "category:write",
  "inventory:adjust",
  "order:read",
  "order:update",
  "customer:read",
  "user:disable", // disable or re-enable an account (ADMIN only; STAFF never has it)
  "audit:read",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  CUSTOMER: [],
  STAFF: ["product:read", "inventory:adjust", "order:read", "order:update"],
  ADMIN: PERMISSIONS,
};

export const isRole = (v: unknown): v is Role => typeof v === "string" && (ROLES as readonly string[]).includes(v);
export const can = (role: unknown, permission: Permission): boolean => isRole(role) && ROLE_PERMISSIONS[role].includes(permission);
/** True for any role allowed into the admin area at all. */
export const isStaffRole = (role: unknown): boolean => isRole(role) && ROLE_PERMISSIONS[role].length > 0;
