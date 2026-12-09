/**
 * `pnpm soc:check`: proves APORIA can reach SOC-Lite and that SOC-Lite accepts its key, by sending ONE clearly
 * labelled `integration_check` event straight to the ingestion endpoint (no database needed). Prints a verdict and
 * the configuration state; never prints the key, the URL path or any response body.
 *
 * Settings come from the environment. If SOC_LITE_URL is not already set it falls back to .env.local, read in-process only.
 */
import { buildSecurityEvent } from "../../src/lib/security-events";
import { sendBatch } from "../../src/lib/soc/client";
import { socConfig } from "../../src/lib/soc/config";

if (!process.env.SOC_LITE_URL) {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    /* no .env.local */
  }
}

async function main() {
  const cfg = socConfig();
  console.log(`configuration: ${cfg.state}${cfg.problems.length ? ` (${cfg.problems.join(", ")})` : ""}`);
  if (!cfg.enabled || !cfg.endpoint) {
    console.log("result: not sent. Set SOC_LITE_URL and SOC_LITE_API_KEY (see docs/SOC-LITE-LOCAL.md).");
    process.exit(cfg.state === "off" ? 0 : 1);
  }
  console.log(`endpoint host: ${cfg.endpoint.host} (${cfg.endpoint.protocol === "https:" ? "https" : "http, loopback or development only"})`);
  const built = buildSecurityEvent("integration_check", { ctx: { ip: null } });
  if (!built.ok) {
    console.log(`result: could not build the event (${built.reason}).`);
    process.exit(1);
  }
  const out = await sendBatch(cfg, [built.event]);
  switch (out.kind) {
    case "ok":
      console.log(out.sent.length === 1 ? "result: ACCEPTED by SOC-Lite (authentication and schema OK)." : `result: REJECTED by SOC-Lite (${out.rejected[0]?.code ?? "unknown"}).`);
      process.exit(out.sent.length === 1 ? 0 : 1);
    case "hold":
      console.log(`result: SOC-Lite refused the request (${out.code}). Check the API key, that its source is active, and the URL.`);
      process.exit(1);
    case "retry":
      console.log(`result: SOC-Lite not reachable or busy (${out.code}). Events would be queued and retried.`);
      process.exit(1);
    default:
      console.log(`result: not accepted (${out.kind}).`);
      process.exit(1);
  }
}
void main();
