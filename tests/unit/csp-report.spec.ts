import { expect, test } from "@playwright/test";

import { MAX_REPORT_BYTES, createLimiter, createLogGate, parseReports, readCapped, redactLocation, redactResource } from "../../src/lib/security/csp-report";
import { REPORTING_ENDPOINTS, buildCsp, generateNonce } from "../../src/lib/security/csp";

const NONCE = generateNonce();
const legacy = (o: Record<string, unknown>) => JSON.stringify({ "csp-report": o });

test.describe("policy declares reporting without weakening anything", () => {
  const csp = buildCsp({ nonce: NONCE });
  test("report-uri and report-to are same-origin, relative, and the group matches the header", () => {
    expect(csp).toContain("report-uri /api/csp-report");
    expect(csp).toContain("report-to csp-endpoint");
    expect(REPORTING_ENDPOINTS).toBe('csp-endpoint="/api/csp-report"');
    expect(csp).not.toMatch(/\*|https?:|report-sample|unsafe-eval/);
    expect(csp.match(/'unsafe-inline'/g)).toHaveLength(1);
  });
});

test.describe("redaction", () => {
  test("resources keep only scheme and host", () => {
    expect(redactResource("https://evil.example.test/steal?token=abc#frag")).toBe("https://evil.example.test");
    expect(redactResource("https://user:pw@evil.example.test:8443/x")).toBe("https://evil.example.test:8443");
    expect(redactResource("inline")).toBe("inline");
    expect(redactResource("eval")).toBe("eval");
    expect(redactResource("data:text/html;base64,SECRETSECRET")).toBe("data");
    expect(redactResource("javascript:alert(1)")).toBe("javascript");
    expect(redactResource("blob:https://x.test/uuid")).toBe("blob");
    expect(redactResource("not a url")).toBe("invalid");
    expect(redactResource(42)).toBe("none");
  });
  test("pages keep the path but never the query, fragment, credentials or identifier-like segments", () => {
    expect(redactLocation("https://shop.example.test/reset-password?token=SECRET#x")).toBe("https://shop.example.test/reset-password");
    expect(redactLocation("https://shop.example.test/account/orders/cm9abcdefghijklmnopqrstu")).toBe("https://shop.example.test/account/orders/:id");
    expect(redactLocation("https://u:p@shop.example.test/a")).toBe("https://shop.example.test/a");
    expect(redactLocation("ftp://x/y")).toBe("other");
  });
  test("a nonce or cookie smuggled into any field never survives", () => {
    const r = parseReports("application/csp-report", legacy({
      "violated-directive": "script-src-elem", "blocked-uri": `https://evil.example.test/?n=${NONCE}`, "document-uri": `https://shop.example.test/p?nonce=${NONCE}`,
      "original-policy": `script-src 'nonce-${NONCE}'`, referrer: "https://r.test/?c=cookie", "script-sample": `nonce-${NONCE}`, "source-file": `https://shop.example.test/_next/a.js?x=${NONCE}`,
    }));
    expect(r.ok).toBe(true);
    expect(JSON.stringify(r)).not.toContain(NONCE);
    expect(JSON.stringify(r)).not.toContain("cookie");
  });
});

test.describe("parsing", () => {
  test("legacy report-uri shape", () => {
    const r = parseReports("application/csp-report", legacy({ "effective-directive": "script-src-elem", "blocked-uri": "inline", "document-uri": "https://s.test/shop", disposition: "enforce", "line-number": 12 }));
    expect(r).toEqual({ ok: true, reports: [{ directive: "script-src-elem", disposition: "enforce", blocked: "inline", page: "https://s.test/shop", source: "none", line: 12 }] });
  });
  test("Reporting API shape, several reports, capped at 10", () => {
    const many = JSON.stringify(Array.from({ length: 25 }, () => ({ type: "csp-violation", body: { effectiveDirective: "img-src", blockedURL: "https://cdn.example.test/a.png", documentURL: "https://s.test/", disposition: "report" } })));
    const r = parseReports("application/reports+json; charset=utf-8", many);
    expect(r.ok && r.reports).toHaveLength(10);
    expect(r.ok && r.reports[0]).toMatchObject({ directive: "img-src", blocked: "https://cdn.example.test", disposition: "report" });
  });
  test("other report types in the same batch are ignored", () => {
    const r = parseReports("application/reports+json", JSON.stringify([{ type: "deprecation", body: {} }, { type: "csp-violation", body: { effectiveDirective: "frame-src" } }]));
    expect(r.ok && r.reports).toHaveLength(1);
  });
  test("an unknown or hostile directive name collapses to 'unknown' (no attacker text reaches the log)", () => {
    const r = parseReports("application/csp-report", legacy({ "violated-directive": "<script>alert(1)</script> x" }));
    expect(r.ok && r.reports[0].directive).toBe("unknown");
  });
  test("rejects wrong content types, malformed JSON and the wrong shape", () => {
    expect(parseReports("text/plain", "{}")).toMatchObject({ ok: false, status: 415 });
    expect(parseReports(null, "{}")).toMatchObject({ ok: false, status: 415 });
    expect(parseReports("application/csp-report", "{not json")).toMatchObject({ ok: false, status: 400, reason: "json" });
    for (const body of ["[]", "{}", "null", "42", '"x"', '{"csp-report":null}', '{"csp-report":{"blocked-uri":"inline"}}', '[{"type":"csp-violation"}]']) {
      expect(parseReports("application/csp-report", body), body).toMatchObject({ ok: false, status: 400, reason: "shape" });
    }
  });
  test("prototype-pollution style keys are inert", () => {
    const r = parseReports("application/csp-report", '{"csp-report":{"violated-directive":"img-src","__proto__":{"polluted":1},"constructor":{"x":1}}}');
    expect(r.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

test.describe("size cap", () => {
  const req = (body: string, headers: Record<string, string> = {}) => new Request("http://localhost/x", { method: "POST", body, headers });
  test("a body within the cap is read whole", async () => {
    expect(await readCapped(req("x".repeat(MAX_REPORT_BYTES)), MAX_REPORT_BYTES)).toHaveLength(MAX_REPORT_BYTES);
  });
  test("one byte over is refused without buffering it all", async () => {
    expect(await readCapped(req("x".repeat(MAX_REPORT_BYTES + 1)), MAX_REPORT_BYTES)).toBeNull();
  });
  test("a lying or huge content-length is refused before reading", async () => {
    expect(await readCapped(req("{}", { "content-length": String(10 * MAX_REPORT_BYTES) }), MAX_REPORT_BYTES)).toBeNull();
  });
  test("a chunked stream larger than the cap stops early", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({ pull(c) { pulled += 1; c.enqueue(new Uint8Array(1024)); if (pulled > 1000) c.close(); } });
    const r = new Request("http://localhost/x", { method: "POST", body: stream, duplex: "half" } as RequestInit);
    expect(await readCapped(r, MAX_REPORT_BYTES)).toBeNull();
    expect(pulled).toBeLessThan(50);
  });
});

test.describe("abuse limits", () => {
  test("limiter: max per window per key, independent keys, window rolls over", () => {
    const l = createLimiter({ windowMs: 1000, max: 3 });
    expect([1, 2, 3, 4, 5].map(() => l.allow("a", 0))).toEqual([true, true, true, false, false]);
    expect(l.allow("b", 0)).toBe(true);
    expect(l.allow("a", 1000)).toBe(true);
  });
  test("limiter memory is bounded: a flood of distinct keys cannot grow it", () => {
    const l = createLimiter({ windowMs: 60_000, max: 5, maxKeys: 100 });
    for (let i = 0; i < 10_000; i++) l.allow(`ip-${i}`, 0);
    expect(l.size()).toBeLessThanOrEqual(100);
  });
  test("log gate: one line per distinct report, a cap on distinct lines, suppressed count carried forward", () => {
    const g = createLogGate({ windowMs: 1000, maxDistinct: 3 });
    expect(g.check("a", 0)).toEqual({ log: true, suppressed: 0 });
    expect(g.check("a", 1)).toEqual({ log: false });
    expect(g.check("b", 2)).toEqual({ log: true, suppressed: 0 });
    expect(g.check("c", 3)).toEqual({ log: true, suppressed: 0 });
    for (let i = 0; i < 1000; i++) expect(g.check(`flood-${i}`, 4)).toEqual({ log: false }); // cap reached
    expect(g.check("a", 1000)).toEqual({ log: true, suppressed: 1001 });
  });
});
