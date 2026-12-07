/**
 * Account types for the future auth milestone. Requirements: secure server-managed sessions
 * (httpOnly cookies, rotation, revocation), password reset via emailed single-use tokens, and
 * roles enforced on the SERVER. The /login, /register and /account screens today are demo UI only.
 */
export type Role = "customer" | "admin";

export type Customer = {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
};

export type SessionInfo = { id: string; customerId: string; createdAt: string; expiresAt: string; userAgent?: string };
