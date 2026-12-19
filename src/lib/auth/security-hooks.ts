import { APIError, createAuthMiddleware } from "better-auth/api";

import { contextFromHeaders, type RequestContext } from "@/lib/security-events";
import { reportSecurityEvent } from "@/lib/soc/emit";

/**
 * Better Auth `hooks.after`: turns authentication outcomes into security events.
 * Runs after the endpoint, so an event is only produced for what really happened (never for a request the
 * before-hook or the handler refused for another reason than the one named). Reporting is fail-open: it can never
 * change the response the customer gets. Nothing from the body except the attempted email (hashed by the producer,
 * never sent) is read, and passwords never touch this module.
 */
const str = (v: unknown) => (typeof v === "string" ? v : undefined);

export const authSecurityHook = createAuthMiddleware(async (ctx) => {
  try {
    const headers = ctx.request?.headers ?? ctx.headers;
    if (!headers) return; // internal (server-to-server) call: no client to report
    const returned = ctx.context.returned;
    const failed = returned instanceof APIError;
    const status = failed ? returned.statusCode : 200;
    const base: RequestContext = contextFromHeaders(headers, { method: "POST", path: `/api/auth${ctx.path}`, statusCode: status });
    const body = (ctx.body ?? {}) as Record<string, unknown>;
    const email = str(body.email);

    switch (ctx.path) {
      case "/sign-in/email": {
        if (failed) {
          // 400 = malformed input (not a credential guess); 401 = wrong credentials. Only guesses are reported.
          if (status === 401 && email) reportSecurityEvent("login_failed", { ctx: base, attemptedEmail: email, reason: "invalid_credentials" });
          // 403 here only happens after the password was verified: valid credentials presented to a DISABLED account.
          if (status === 403 && email) reportSecurityEvent("login_failed", { ctx: base, attemptedEmail: email, reason: "account_disabled" });
        } else {
          const session = ctx.context.newSession;
          reportSecurityEvent("login_succeeded", { ctx: base, userId: session?.user.id, attemptedEmail: session?.user.email ?? email, sessionId: session?.session.id });
        }
        return;
      }
      case "/sign-up/email": {
        if (failed) return; // validation and duplicate-email refusals are not security events
        const session = ctx.context.newSession;
        const address = session?.user.email ?? email;
        reportSecurityEvent("account_registered", {
          ctx: base,
          userId: session?.user.id,
          attemptedEmail: address,
          meta: { email_domain: address?.split("@")[1]?.toLowerCase(), marketing_opt_in: body.marketingConsent === true },
        });
        return;
      }
      case "/request-password-reset": {
        // The endpoint answers identically whether or not the account exists; so do we (always reported, no verdict).
        if (!failed && email) reportSecurityEvent("password_reset_requested", { ctx: base, attemptedEmail: email, meta: { delivery: "email" } });
        return;
      }
      case "/reset-password": {
        reportSecurityEvent(failed ? "password_reset_failed" : "password_reset_completed", { ctx: base, reason: failed ? "invalid_token" : undefined });
        return;
      }
    }
  } catch {
    // never let reporting affect authentication
  }
});
