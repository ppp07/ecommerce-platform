import { prismaAdapter } from "@better-auth/prisma-adapter";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";

import { getDb } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { sendEmail } from "@/lib/email";
import { resetPasswordEmail, verificationEmail } from "@/lib/email/templates";
import { confirmationLink, issueVerificationToken } from "./email-verification";
import { validatePassword } from "./password-policy";
import { authSecurityHook } from "./security-hooks";

/**
 * Better Auth, self-hosted: users, sessions, accounts and verification tokens live in our Neon database.
 * Created lazily so that importing this module never needs a database (build, tooling).
 *
 * Decisions (see docs/AUTH.md):
 *  - email + password only; scrypt hashing is the library default and lives in accounts.password;
 *  - sessions are opaque, revocable rows (7 days, refreshed daily) in an httpOnly, SameSite=Lax cookie;
 *  - email verification is NOT required to sign in, but IS required to check out (enforced in checkout);
 *  - rate limits are stored in the database; `role` can never be set by a client.
 */
const DEV_SECRET = "dev-only-secret-do-not-use-in-production-0000000000000000";

/** In production the secret is validated (32+ characters, not a placeholder) before this is ever reached; the
 *  development default exists only for `next dev` and tests and can never be returned when NODE_ENV=production. */
function secret(): string {
  const s = process.env.BETTER_AUTH_SECRET?.trim();
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("BETTER_AUTH_SECRET (32+ characters) must be set in production.");
  return DEV_SECRET;
}

export function createAuth() {
  // Validated, typed settings (src/lib/env): base URL, trusted origins and cookie security are explicit, never guessed.
  // A production server with a missing or malformed value throws here with the variable NAME (never its value).
  const { baseURL: url, useSecureCookies, trustedOrigins } = getEnv().auth;
  return betterAuth({
    appName: "APORIA",
    secret: secret(),
    ...(url ? { baseURL: url } : {}),
    trustedOrigins,
    database: prismaAdapter(getDb(), { provider: "postgresql" }),

    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      autoSignIn: true,
      requireEmailVerification: false,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await sendEmail(resetPasswordEmail(user.email, user.name, url));
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      // Better Auth's own link carries a stateless signed token (not stored, not single-use, signs the holder in).
      // We ignore it and send our own: a random token stored hashed, single-use, 24 h (see email-verification.ts).
      // Its /verify-email endpoint is closed below, so this is the only way to verify an address.
      sendVerificationEmail: async ({ user, url }) => {
        const token = await issueVerificationToken(user.id);
        await sendEmail(verificationEmail(user.email, user.name, confirmationLink(url, token)));
      },
    },

    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },

    user: {
      additionalFields: {
        role: { type: "string", required: false, defaultValue: "CUSTOMER", input: false },
        // ACTIVE | DISABLED. Read on every request (lib/auth/session.ts); never settable by a client.
        status: { type: "string", required: false, defaultValue: "ACTIVE", input: false },
        phone: { type: "string", required: false, input: true },
        marketingConsent: { type: "boolean", required: false, defaultValue: false, input: true },
        marketingConsentAt: { type: "date", required: false, input: false },
        privacyAcceptedAt: { type: "date", required: false, input: false },
      },
    },

    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 300, max: 3 },
        "/send-verification-email": { window: 300, max: 3 },
        "/reset-password": { window: 300, max: 5 },
      },
    },

    advanced: {
      cookiePrefix: "aporia",
      useSecureCookies, // true for every production deployment except a loopback address; host-only cookies (no Domain attribute)
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
    },

    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const body = (ctx.body ?? {}) as Record<string, unknown>;
        if (ctx.path === "/verify-email") throw new APIError("NOT_FOUND", { message: "Not found" });
        if (ctx.path === "/sign-up/email") {
          if (body.acceptPrivacy !== true) throw new APIError("BAD_REQUEST", { message: "Please accept the privacy notice to create an account." });
          const problem = validatePassword(String(body.password ?? ""), String(body.email ?? ""));
          if (problem) throw new APIError("BAD_REQUEST", { message: problem });
        }
        if (ctx.path === "/reset-password" || ctx.path === "/change-password" || ctx.path === "/set-password") {
          const problem = validatePassword(String(body.newPassword ?? ""));
          if (problem) throw new APIError("BAD_REQUEST", { message: problem });
        }
      }),
      after: authSecurityHook,
    },

    databaseHooks: {
      // A disabled account can never obtain a session, by any route (sign-in, sign-up, anything else that creates
      // one). This runs after the password has been verified, so it reveals nothing to someone who does not
      // already hold valid credentials. Existing sessions are deleted when the account is disabled.
      session: {
        create: {
          before: async (session) => {
            const owner = await getDb().user.findUnique({ where: { id: session.userId }, select: { status: true } });
            if (owner?.status !== "ACTIVE") throw new APIError("FORBIDDEN", { message: "This account is disabled.", code: "ACCOUNT_DISABLED" });
          },
        },
      },
      user: {
        create: {
          before: async (user) => {
            const consent = user.marketingConsent === true;
            return { data: { ...user, role: "CUSTOMER", privacyAcceptedAt: new Date(), marketingConsent: consent, marketingConsentAt: consent ? new Date() : null } };
          },
        },
      },
    },

    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;
let instance: Auth | undefined;
export const getAuth = (): Auth => (instance ??= createAuth());
