import { toNextJsHandler } from "better-auth/next-js";

import { getAuth } from "@/lib/auth/server";
import { contextFromHeaders } from "@/lib/security-events";
import { reportSecurityEvent } from "@/lib/soc/emit";

// The auth instance is created lazily so that building or importing never requires a database.
export const dynamic = "force-dynamic";

/** Rate-limit refusals happen inside Better Auth's router, before any hook runs, so they are reported here. */
async function handle(req: Request, run: (req: Request) => Promise<Response>): Promise<Response> {
  const res = await run(req);
  if (res.status === 429) {
    const path = new URL(req.url).pathname.replace(/^\/api\/auth/, "");
    const endpoint = /^\/[a-z0-9/-]{1,64}$/.test(path) ? path : "other";
    reportSecurityEvent("auth_rate_limited", { ctx: contextFromHeaders(req.headers, { method: req.method, path: "/api/auth/{endpoint}", statusCode: 429 }), meta: { endpoint } });
  }
  return res;
}

export const GET = (req: Request) => handle(req, toNextJsHandler(getAuth()).GET);
export const POST = (req: Request) => handle(req, toNextJsHandler(getAuth()).POST);
