/**
 * SOC-Lite connection settings, read from the SERVER environment only. There is deliberately no NEXT_PUBLIC_ variant:
 * the key must never reach browser code.
 *
 *   SOC_LITE_URL          base URL of SOC-Lite (https://soc.example.com). HTTPS is required outside loopback in production.
 *   SOC_LITE_API_KEY      the ingest key issued for the registered source "aporia-<environment>".
 *   SOC_LITE_ENABLED      "0" / "false" switches reporting off without removing the settings.
 *   SOC_LITE_TIMEOUT_MS   per-request timeout, 1000 to 15000 (default 5000).
 *   SOC_LITE_ENV          environment label (prod, staging, dev, test); defaults from VERCEL_ENV / NODE_ENV.
 */
export type SocProblem = "url_missing" | "key_missing" | "url_invalid" | "url_has_credentials" | "insecure_url" | "key_malformed";
export type SocConfig = {
  /** True only when reporting is on AND the settings are usable. */
  enabled: boolean;
  /** "off" = not configured or switched off (normal); "misconfigured" = something is set but unusable. */
  state: "on" | "off" | "misconfigured";
  endpoint: URL | null;
  apiKey: string | null;
  timeoutMs: number;
  problems: SocProblem[];
};

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const OFF = new Set(["0", "false", "off", "no"]);

export function socConfig(env: NodeJS.ProcessEnv = process.env): SocConfig {
  const rawUrl = env.SOC_LITE_URL?.trim();
  const apiKey = env.SOC_LITE_API_KEY?.trim() || null;
  const timeoutMs = Math.min(15_000, Math.max(1_000, Number.parseInt(env.SOC_LITE_TIMEOUT_MS ?? "", 10) || 5_000));
  const off = { enabled: false, state: "off" as const, endpoint: null, apiKey: null, timeoutMs, problems: [] as SocProblem[] };

  if (OFF.has((env.SOC_LITE_ENABLED ?? "").trim().toLowerCase())) return off;
  if (!rawUrl && !apiKey) return off; // integration simply not set up

  const problems: SocProblem[] = [];
  if (!rawUrl) problems.push("url_missing");
  if (!apiKey) problems.push("key_missing");
  else if (apiKey.length < 16 || /[\s\u0000-\u001f]/.test(apiKey)) problems.push("key_malformed");

  let endpoint: URL | null = null;
  if (rawUrl) {
    try {
      const base = new URL(rawUrl);
      if (base.protocol !== "https:" && base.protocol !== "http:") throw new Error("protocol");
      if (base.username || base.password) problems.push("url_has_credentials");
      else if (base.protocol === "http:" && env.NODE_ENV === "production" && !LOOPBACK.has(base.hostname)) problems.push("insecure_url");
      else {
        if (!base.pathname.endsWith("/")) base.pathname += "/";
        endpoint = new URL("api/v1/ingest/events", base);
      }
    } catch {
      problems.push("url_invalid");
    }
  }
  if (problems.length > 0 || !endpoint || !apiKey) return { enabled: false, state: "misconfigured", endpoint: null, apiKey: null, timeoutMs, problems };
  return { enabled: true, state: "on", endpoint, apiKey, timeoutMs, problems: [] };
}
