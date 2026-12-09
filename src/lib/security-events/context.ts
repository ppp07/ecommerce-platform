import { isIP } from "node:net";

/** What we know about the request an event belongs to. Built once, synchronously, while request data is available. */
export type RequestContext = {
  /** Client address as the platform reports it; null when there is no trustworthy one. */
  ip: string | null;
  userAgent?: string;
  requestId?: string;
  method?: string;
  /** A route TEMPLATE (e.g. /admin/products/{id}), never a URL with a query string. */
  path?: string;
  statusCode?: number;
};

const validIp = (v: string | null | undefined): string | null => {
  const t = v?.trim();
  return t && isIP(t) ? t : null;
};

/**
 * Client IP from the platform's forwarding header: the first valid entry of x-forwarded-for, else x-real-ip.
 * This is the same trust assumption as APORIA's own rate limiter: correct on Vercel (the platform sets it);
 * behind any other proxy the proxy must overwrite the header, or a client could choose the IP that
 * SOC-Lite's IP-based detection is keyed on.
 */
export function clientIpFrom(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = validIp(forwarded.split(",")[0]);
    if (first) return first;
  }
  return validIp(headers.get("x-real-ip"));
}

/** Header set by proxy.ts on private routes: the request pathname. Untrusted on other routes (the producer validates it). */
export const PATH_HEADER = "x-aporia-path";

/** Turns a pathname into a route template: id-like segments (uuid, cuid, long tokens) become {id}. */
export function templatePath(pathname: string): string {
  return pathname
    .split("/")
    .map((seg) => (/^[0-9a-f-]{16,}$/i.test(seg) || /^c[a-z0-9]{20,}$/.test(seg) || seg.length >= 24 ? "{id}" : seg))
    .join("/");
}

export function contextFromHeaders(headers: Headers, extra: Pick<RequestContext, "method" | "path" | "statusCode"> = {}): RequestContext {
  const requestId = headers.get("x-vercel-id") ?? headers.get("x-request-id") ?? undefined;
  const forwardedPath = headers.get(PATH_HEADER);
  extra = {
    ...extra,
    path: extra.path ?? (forwardedPath && forwardedPath.startsWith("/") ? templatePath(forwardedPath.split(/[?#]/)[0]) : undefined),
    method: extra.method ?? (headers.get("next-action") ? "POST" : undefined),
  };
  return {
    ip: clientIpFrom(headers),
    userAgent: headers.get("user-agent") ?? undefined,
    requestId: requestId && /^[A-Za-z0-9._:-]{1,64}$/.test(requestId) ? requestId : undefined,
    ...extra,
  };
}
