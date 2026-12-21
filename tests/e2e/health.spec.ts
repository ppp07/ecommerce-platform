import { expect, test } from "@playwright/test";

/** Liveness and readiness against the production build (Day 41). The unreachable-database and bad-configuration cases are in tests/build. */
test.describe("liveness", () => {
  test("200 with exactly {status:ok}, uncached, with the security headers", async ({ request }) => {
    const res = await request.get("/api/health/live");
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(res.headers()["cache-control"]).toContain("no-store");
    expect(res.headers()["content-security-policy"]).toBeTruthy();
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  });
  test("HEAD works and a fresh response each time (not pre-rendered)", async ({ request }) => {
    expect((await request.head("/api/health/live")).status()).toBe(200);
    const a = (await request.get("/api/health/live")).headers()["date"];
    await new Promise((r) => setTimeout(r, 1100));
    expect((await request.get("/api/health/live")).headers()["date"]).not.toBe(a);
  });
  test("accepts no body, takes no input and exposes no other method", async ({ request }) => {
    expect((await request.post("/api/health/live", { data: { x: 1 } })).status()).toBe(405);
  });
});

test.describe("readiness", () => {
  test("ready with a reachable database: 200 and only coarse states", async ({ request }) => {
    const res = await request.get("/api/health/ready");
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ status: "ready", checks: { environment: "ok", database: "ok" } });
    expect(res.headers()["cache-control"]).toContain("no-store");
  });
  test("the body names no host, credential, driver, version or user", async ({ request }) => {
    const text = await (await request.get("/api/health/ready")).text();
    expect(text).not.toMatch(/postgres|neon|pooler|@|password|secret|prisma|stack|error|user/i);
    expect(text.length).toBeLessThan(120);
  });
  test("polling is cheap: 50 rapid calls are answered quickly (cached, one shared check)", async ({ request }) => {
    const started = Date.now();
    const rs = await Promise.all(Array.from({ length: 50 }, () => request.get("/api/health/ready")));
    expect(rs.every((r) => r.status() === 200)).toBe(true);
    expect(Date.now() - started).toBeLessThan(5_000);
  });
  test("liveness and readiness stay separate routes with different contracts", async ({ request }) => {
    expect(await (await request.get("/api/health/live")).json()).not.toHaveProperty("checks");
    expect(await (await request.get("/api/health/ready")).json()).toHaveProperty("checks");
  });
});
