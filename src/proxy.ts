import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

import { envMode } from "@/lib/env/validate";
import { REPORTING_ENDPOINTS, buildCsp, generateNonce } from "@/lib/security/csp";

/**
 * Two jobs on every page request:
 *  1. Content-Security-Policy with a fresh nonce (src/lib/security/csp.ts). The policy goes on the REQUEST headers so
 *     Next.js stamps the nonce on its scripts while rendering, and on the RESPONSE so the browser enforces it. The nonce is
 *     never logged and never reused.
 *  2. An OPTIMISTIC gate: visitors without a session cookie are redirected away from private areas so they never see a flash
 *     of protected UI. It is NOT authorization: the session is re-validated against the database by `lib/auth/session.ts` in
 *     every protected page, Server Action and Route Handler.
 */
const PRIVATE = /^\/(account|checkout|verify-email|admin)(\/|$)/;

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const mode = envMode(process.env);
  const csp = buildCsp({ nonce: generateNonce(), dev: process.env.NODE_ENV !== "production", upgradeInsecure: mode === "production" });
  const isPrivate = PRIVATE.test(pathname) && pathname !== "/admin/login";

  if (isPrivate && !getSessionCookie(request, { cookiePrefix: "aporia" })) {
    const target = pathname.startsWith("/admin") ? "/admin/login" : "/login";
    const url = new URL(target, request.url);
    if (target === "/login") url.searchParams.set("next", pathname + search);
    const redirect = NextResponse.redirect(url);
    redirect.headers.set("Cache-Control", "private, no-store");
    redirect.headers.set("Content-Security-Policy", csp);
    redirect.headers.set("Reporting-Endpoints", REPORTING_ENDPOINTS);
    return redirect;
  }

  // The pathname (no query) travels as a request header so security events can name the route they came from.
  const forwarded = new Headers(request.headers);
  forwarded.set("Content-Security-Policy", csp);
  forwarded.set("x-aporia-path", pathname); // always overwritten, so a client-supplied value never reaches a security event
  const res = NextResponse.next({ request: { headers: forwarded } });
  res.headers.set("Content-Security-Policy", csp);
  res.headers.set("Reporting-Endpoints", REPORTING_ENDPOINTS);
  if (isPrivate) res.headers.set("Cache-Control", "private, no-store");
  return res;
}

// Every request except Next's own static output and plain static files (which carry no script). API routes are included on
// purpose: the policy on a JSON or error response is defence in depth, and a security journey requires it.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:png|jpe?g|webp|avif|svg|gif|ico|woff2?|txt|xml|webmanifest)$).*)"],
};
