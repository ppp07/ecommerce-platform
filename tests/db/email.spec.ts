import { rm } from "node:fs/promises";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { emailMode, devInboxAvailable, readOutbox, sendEmail } from "../../src/lib/email";

/** Pure unit tests of the email layer. No network: Resend is simulated by replacing `fetch`. */
const KEYS = ["RESEND_API_KEY", "EMAIL_FROM", "EMAIL_OUTBOX", "NODE_ENV"] as const;
const env = process.env as Record<string, string | undefined>;
let saved: Record<string, string | undefined> = {};
test.beforeEach(() => { saved = Object.fromEntries(KEYS.map((k) => [k, env[k]])); for (const k of KEYS) delete env[k]; });
test.afterEach(() => { for (const k of KEYS) { if (saved[k] === undefined) delete env[k]; else env[k] = saved[k]; } });

test("mode: real delivery needs BOTH the API key and a sender; production never falls back to files by accident", () => {
  env.NODE_ENV = "development";
  expect(emailMode()).toBe("dev-outbox");
  env.RESEND_API_KEY = "re_test";
  expect(emailMode(), "key without sender").toBe("dev-outbox");
  env.EMAIL_FROM = "APORIA <orders@example.com>";
  expect(emailMode()).toBe("resend");
  delete env.RESEND_API_KEY; delete env.EMAIL_FROM;
  env.NODE_ENV = "production";
  expect(emailMode()).toBe("unconfigured");
  expect(devInboxAvailable()).toBe(false);
  env.EMAIL_OUTBOX = "1"; // the CI/e2e switch: files are written, but the viewer must still not exist
  expect(emailMode()).toBe("dev-outbox");
  expect(devInboxAvailable(), "no inbox page in production").toBe(false);
});

test("Resend request: endpoint, bearer auth, sender, recipient, subject and bodies", async () => {
  env.NODE_ENV = "production";
  env.RESEND_API_KEY = "re_unit_test_key";
  env.EMAIL_FROM = "APORIA <orders@example.com>";
  const real = globalThis.fetch;
  let seen: { url: string; init: RequestInit } | undefined;
  globalThis.fetch = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response("{}", { status: 200 }); }) as typeof fetch;
  try {
    const r = await sendEmail({ to: "a@b.example", subject: "S", html: "<p>h</p>", text: "t" });
    expect(r).toEqual({ delivered: true, transport: "resend" });
    expect(seen?.url).toBe("https://api.resend.com/emails");
    expect(seen?.init.method).toBe("POST");
    expect((seen?.init.headers as Record<string, string>).Authorization).toBe("Bearer re_unit_test_key");
    expect(JSON.parse(String(seen?.init.body))).toEqual({ from: "APORIA <orders@example.com>", to: ["a@b.example"], subject: "S", html: "<p>h</p>", text: "t" });
  } finally { globalThis.fetch = real; }
});

test("a provider rejection throws without leaking the key or the message", async () => {
  env.NODE_ENV = "production";
  env.RESEND_API_KEY = "re_unit_test_key";
  env.EMAIL_FROM = "APORIA <orders@example.com>";
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response('{"message":"domain not verified"}', { status: 403 })) as typeof fetch;
  try {
    const err = await sendEmail({ to: "a@b.example", subject: "S", html: "x", text: "https://site/confirm-email?token=SECRETTOKEN" }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect(String((err as Error).message)).toContain("403");
    expect(String((err as Error).message)).not.toMatch(/re_unit_test_key|SECRETTOKEN/);
  } finally { globalThis.fetch = real; }
});

test("production without a provider sends nothing, stores nothing and logs no token", async () => {
  env.NODE_ENV = "production";
  const logs: string[] = [];
  const e = console.error, l = console.log;
  console.error = (...a: unknown[]) => logs.push(a.join(" "));
  console.log = (...a: unknown[]) => logs.push(a.join(" "));
  try {
    const r = await sendEmail({ to: "a@b.example", subject: "S", html: "x", text: "https://site/confirm-email?token=SECRETTOKEN" });
    expect(r).toEqual({ delivered: false, transport: "none" });
    expect(logs.join("\n")).not.toContain("SECRETTOKEN");
    expect(await readOutbox(), "the outbox can never be listed in production").toEqual([]);
  } finally { console.error = e; console.log = l; }
});

test("development outbox: the file holds the message, the log line does not contain the link", async () => {
  env.NODE_ENV = "development";
  const logs: string[] = [];
  const l = console.log;
  console.log = (...a: unknown[]) => logs.push(a.join(" "));
  const to = `unit-${Date.now()}@aporia-test.example`;
  try {
    const r = await sendEmail({ to, subject: "Unit outbox", html: "x", text: "go https://localhost:3000/confirm-email?token=SECRETTOKEN" });
    expect(r).toEqual({ delivered: true, transport: "outbox" });
  } finally { console.log = l; }
  expect(logs.join("\n")).not.toContain("SECRETTOKEN");
  const mine = (await readOutbox()).filter((m) => m.to === to);
  expect(mine).toHaveLength(1);
  expect(mine[0].text).toContain("SECRETTOKEN");
  await rm(join(process.cwd(), ".data", "outbox", mine[0].file), { force: true }); // leave the developer's inbox as we found it
});
