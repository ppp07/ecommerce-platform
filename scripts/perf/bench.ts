/**
 * Storefront benchmark (Day 40). Reproducible, read-only against the site; read-only SELECTs against the database.
 *
 *   pnpm perf:bench --base http://localhost:3200 --label after [--n 30] [--db-stats] [--out docs/day-40-evidence/perf-after.json]
 *
 * Start the production build first (`pnpm build && pnpm start -p 3200`). For each page it sends one cold-ish warm-up, then N
 * sequential requests, and reports time to first byte (headers) and time to last byte (body) percentiles, raw and gzip
 * HTML size, and (with --db-stats) the number of database transactions the server committed meanwhile, read from
 * pg_stat_database. That counter is per DATABASE, so the number is only meaningful when nothing else uses it; it is
 * approximate (statistics flush with a short delay) and includes this script's own two reads (subtracted).
 * Nothing is printed from any environment file; DATABASE_URL is read in-process only for --db-stats.
 */
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const args = process.argv.slice(2);
const opt = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const base = opt("base", "http://localhost:3200")!;
const label = opt("label", "run")!;
const N = Number(opt("n", "30"));
const out = opt("out");
const withDb = args.includes("--db-stats");

const PAGES = ["/", "/shop", "/products/wireless-anc-headphones", "/collections/audio", "/search?q=keyboard", "/gadget-match", "/login", "/privacy"];

const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const round = (n: number) => Math.round(n * 10) / 10;

async function dbCounter(): Promise<(() => Promise<number>) | null> {
  if (!withDb) return null;
  try {
    process.loadEnvFile(".env.local");
  } catch {
    /* env may come from the shell */
  }
  if (!process.env.DATABASE_URL) return null;
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const { PrismaClient } = await import("../../src/generated/prisma/client");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 }) });
  return async () => {
    await new Promise((r) => setTimeout(r, 3500)); // let the statistics collector flush
    const rows = await db.$queryRaw<{ n: bigint }[]>`SELECT (xact_commit + xact_rollback)::bigint AS n FROM pg_stat_database WHERE datname = current_database()`;
    return Number(rows[0].n);
  };
}

async function once(path: string) {
  const t0 = performance.now();
  const res = await fetch(base + path, { headers: { "accept-encoding": "identity" }, redirect: "manual" });
  const ttfb = performance.now() - t0;
  const body = Buffer.from(await res.arrayBuffer());
  return { status: res.status, ttfb, ttlb: performance.now() - t0, bytes: body.length, gzip: gzipSync(body).length };
}

/** `--cold K`: restart the server first, then call this once. K concurrent first requests to /shop against an EMPTY catalogue cache. */
async function cold(k: number) {
  const counter = await dbCounter();
  const before = counter ? await counter() : 0;
  const t0 = performance.now();
  const runs = await Promise.all(Array.from({ length: k }, () => once("/shop")));
  const wall = performance.now() - t0;
  const after = counter ? await counter() : 0;
  const result = {
    label, mode: "cold-burst", clients: k, statuses: [...new Set(runs.map((r) => r.status))],
    ttfbMs: { min: round(Math.min(...runs.map((r) => r.ttfb))), max: round(Math.max(...runs.map((r) => r.ttfb))) },
    wallMs: round(wall),
    ...(counter ? { dbTransactionsTotal: after - before - 1 } : {}),
  };
  console.log(JSON.stringify(result));
  if (out) writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
}

async function main() {
  if (args.includes("--cold")) return cold(Number(opt("cold", "1")));
  const counter = await dbCounter();
  const pages: Record<string, unknown> = {};
  for (const path of PAGES) {
    await once(path); // warm-up (fills the 300 s catalogue cache on the first page)
    const before = counter ? await counter() : 0;
    const runs = [];
    for (let i = 0; i < N; i++) runs.push(await once(path));
    const after = counter ? await counter() : 0;
    const ttfb = runs.map((r) => r.ttfb);
    const ttlb = runs.map((r) => r.ttlb);
    pages[path] = {
      status: [...new Set(runs.map((r) => r.status))],
      ttfbMs: { p50: round(pct(ttfb, 50)), p95: round(pct(ttfb, 95)), max: round(Math.max(...ttfb)) },
      ttlbMs: { p50: round(pct(ttlb, 50)), p95: round(pct(ttlb, 95)) },
      htmlBytes: runs[0].bytes,
      htmlGzipBytes: runs[0].gzip,
      ...(counter ? { dbTransactionsPerRequest: round((after - before - 1) / N) } : {}),
    };
    console.log(path.padEnd(40), JSON.stringify(pages[path]));
  }
  // Throughput: 8 concurrent clients, 6 rounds, /shop.
  const t0 = performance.now();
  let done = 0;
  await Promise.all(Array.from({ length: 8 }, async () => { for (let i = 0; i < 6; i++) { await once("/shop"); done++; } }));
  const concurrent = { requests: done, clients: 8, requestsPerSecond: round(done / ((performance.now() - t0) / 1000)) };
  console.log("concurrent /shop".padEnd(40), JSON.stringify(concurrent));
  const result = { label, base, n: N, date: new Date().toISOString(), node: process.version, pages, concurrent };
  if (out) writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
}
main().then(() => process.exit(0), (e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
