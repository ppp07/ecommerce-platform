import "server-only";

import { headers } from "next/headers";

/**
 * The nonce of THIS request, read from the Content-Security-Policy that `src/proxy.ts` placed on the request headers
 * (the same place Next.js reads it from to stamp its own scripts). For client libraries that inject their own <style> or
 * <script> elements and must be handed the nonce explicitly, such as Motion (`<MotionConfig nonce>`). Calling it makes the
 * page dynamic, which every page already is. Returns undefined outside a proxied request (static files, tests).
 * Never log the value.
 */
export async function getNonce(): Promise<string | undefined> {
  const csp = (await headers()).get("content-security-policy");
  return csp?.match(/'nonce-([A-Za-z0-9+/]{22}==)'/)?.[1];
}
