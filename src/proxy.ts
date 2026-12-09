import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * OPTIMISTIC gate only: redirects visitors without a session cookie away from private areas so they
 * never see a flash of protected UI. It is NOT authorization: the session is re-validated against the
 * database by `lib/auth/session.ts` in every protected page, Server Action and Route Handler.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/admin/login") return NextResponse.next();
  if (!getSessionCookie(request, { cookiePrefix: "aporia" })) {
    const target = pathname.startsWith("/admin") ? "/admin/login" : "/login";
    const url = new URL(target, request.url);
    if (target === "/login") url.searchParams.set("next", pathname + search);
    const redirect = NextResponse.redirect(url);
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  }
  // The pathname (no query) travels as a request header so security events can name the route they came from.
  const forwarded = new Headers(request.headers);
  forwarded.set("x-aporia-path", pathname);
  const res = NextResponse.next({ request: { headers: forwarded } });
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}

export const config = { matcher: ["/account/:path*", "/admin/:path*", "/checkout/:path*", "/verify-email/:path*"] };
