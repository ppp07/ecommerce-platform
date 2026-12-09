import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

/** A stand-in for SOC-Lite's ingestion endpoint, used ONLY by delivery unit tests (real end-to-end tests use a real SOC-Lite). */
export type Seen = { method: string; url: string; headers: IncomingMessage["headers"]; events: Record<string, unknown>[] };
export type Reply = { status: number; body?: unknown; headers?: Record<string, string>; delayMs?: number };
export type Handler = (seen: Seen, n: number) => Reply | Promise<Reply>;

export const KEY = "test-ingest-key-0123456789abcdef";

/** Accepts every event: the 201 reply of the real endpoint. */
export const accept: Handler = (s) => ({ status: 201, body: { accepted: s.events.length, duplicates: 0, rejected: 0, failed: 0, errors: [], errors_truncated: false } });

export async function startMock(handler: Handler = accept, fixedPort = 0) {
  const seen: Seen[] = [];
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", async () => {
      let events: Record<string, unknown>[] = [];
      try {
        events = (JSON.parse(Buffer.concat(chunks).toString("utf8")) as { events: Record<string, unknown>[] }).events;
      } catch { /* leave empty */ }
      const entry: Seen = { method: req.method ?? "", url: req.url ?? "", headers: req.headers, events };
      seen.push(entry);
      const reply = await handler(entry, seen.length);
      if (reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs));
      res.writeHead(reply.status, { "content-type": "application/json", ...(reply.headers ?? {}) });
      res.end(reply.body === undefined ? "" : JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((r) => server.listen(fixedPort, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    seen,
    close: () => new Promise<void>((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
  };
}
