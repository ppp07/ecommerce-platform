import { expect, test, type APIRequestContext } from "@playwright/test";

/**
 * The CSP report endpoint over HTTP (Day 41). Parsing and redaction are in tests/unit/csp-report.spec.ts. Each test uses its own
 * client address (x-forwarded-for) so the per-client rate limit of one test cannot affect another.
 */
// Projects (desktop, mobile) and retries share one server and its in-memory limiter, so addresses must be unique per call, not per name.
const runId = Math.floor(Math.random() * 60000) + 1;
let n = 0;
const ip = () => `198.51.${(runId + ++n) % 256}.${Math.floor((runId + n) / 256) % 254 + 1}`;
const unique = () => ip();
const legacy = { "csp-report": { "violated-directive": "script-src-elem", "blocked-uri": "https://evil.example.test/x.js?secret=1", "document-uri": "http://localhost:3100/shop?q=1", disposition: "enforce" } };
const post = (r: APIRequestContext, data: string | object, type = "application/csp-report", from = ip()) =>
  r.post("/api/csp-report", { data: typeof data === "string" ? data : JSON.stringify(data), headers: { "content-type": type, "x-forwarded-for": from } });

test.describe("the policy advertises the endpoint", () => {
  test("report-uri, report-to and Reporting-Endpoints on pages", async ({ request }) => {
    const h = (await request.get("/shop")).headers();
    expect(h["content-security-policy"]).toContain("report-uri /api/csp-report");
    expect(h["content-security-policy"]).toContain("report-to csp-endpoint");
    expect(h["reporting-endpoints"]).toBe('csp-endpoint="/api/csp-report"');
  });
});

test.describe("accepts", () => {
  test("a legacy report-uri report: 204, empty body, nothing set, uncached", async ({ request }) => {
    const res = await post(request, legacy);
    expect(res.status()).toBe(204);
    expect(await res.text()).toBe("");
    expect(res.headers()["set-cookie"]).toBeUndefined();
    expect(res.headers()["cache-control"]).toContain("no-store");
  });
  test("a Reporting API batch", async ({ request }) => {
    const batch = [{ type: "csp-violation", age: 0, url: "http://localhost/", body: { effectiveDirective: "img-src", blockedURL: "https://cdn.example.test/a.png", documentURL: "http://localhost/", disposition: "report" } }];
    expect((await post(request, batch, "application/reports+json")).status()).toBe(204);
  });
});

test.describe("rejects", () => {
  test("malformed JSON and wrong shapes: 400", async ({ request }) => {
    for (const body of ["{nope", "[]", "{}", "null", '{"csp-report":"x"}']) expect((await post(request, body)).status(), body).toBe(400);
  });
  test("wrong content type: 415", async ({ request }) => {
    expect((await post(request, legacy, "text/plain")).status()).toBe(415);
    expect((await post(request, legacy, "application/x-www-form-urlencoded")).status()).toBe(415);
  });
  test("oversized body: 413, at 9 KB and at 5 MB", async ({ request }) => {
    expect((await post(request, "x".repeat(9 * 1024))).status()).toBe(413);
    expect((await post(request, JSON.stringify({ "csp-report": { "violated-directive": "img-src", pad: "y".repeat(5 * 1024 * 1024) } }))).status()).toBe(413);
  });
  test("other methods: 405", async ({ request }) => {
    expect((await request.get("/api/csp-report")).status()).toBe(405);
    expect((await request.put("/api/csp-report", { data: "{}" })).status()).toBe(405);
    expect((await request.delete("/api/csp-report")).status()).toBe(405);
  });
  test("a report cannot reach any application behaviour: no auth, cookies ignored, nothing echoed", async ({ request }) => {
    const res = await request.post("/api/csp-report", { data: JSON.stringify(legacy), headers: { "content-type": "application/csp-report", cookie: "aporia.session_token=forged", "x-forwarded-for": ip() } });
    expect(res.status()).toBe(204);
    expect(await res.text()).toBe("");
  });
});

test.describe("abuse limits", () => {
  test("one client is limited to 20 per minute (429 with Retry-After); other clients are unaffected", async ({ request }) => {
    const abuser = unique();
    const statuses: number[] = [];
    for (let i = 0; i < 30; i++) statuses.push((await post(request, legacy, "application/csp-report", abuser)).status());
    expect(statuses.slice(0, 20).every((s) => s === 204)).toBe(true);
    expect(statuses.slice(20).every((s) => s === 429)).toBe(true);
    const limited = await post(request, legacy, "application/csp-report", abuser);
    expect(limited.status()).toBe(429);
    expect(limited.headers()["retry-after"]).toBe("60");
    expect((await post(request, legacy, "application/csp-report", unique())).status()).toBe(204);
  });
  test("malformed and oversized requests count against the limit too (rejecting is not free)", async ({ request }) => {
    const abuser = unique();
    for (let i = 0; i < 20; i++) await post(request, "{bad", "application/csp-report", abuser);
    expect((await post(request, legacy, "application/csp-report", abuser)).status()).toBe(429);
  });
});

// Not tested here: a REAL browser delivering a report. Playwright's headless Chromium shell sends no CSP reports at all (checked
// against a plain local fixture with and without request interception), so delivery is verified on the Day 42 preview in a real
// browser. The contract above uses the two payload shapes the specifications define.
