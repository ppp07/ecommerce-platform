import { socConfig, type SocProblem } from "./config";
import { socEnvironment } from "../security-events";
import { socMetrics } from "./metrics";
import { stats } from "./outbox";

/** Configuration and queue status. Contains NO secret: not the key, not the URL path or query, only the host name. */
export type SocHealth = {
  state: "on" | "off" | "misconfigured";
  problems: SocProblem[];
  environment: string;
  endpointHost: string | null;
  https: boolean | null;
  timeoutMs: number;
  outbox: Awaited<ReturnType<typeof stats>> | { error: "unavailable" };
  process: typeof socMetrics;
};

export async function socHealth(): Promise<SocHealth> {
  const cfg = socConfig();
  let outbox: SocHealth["outbox"];
  try {
    outbox = await stats(socEnvironment());
  } catch {
    outbox = { error: "unavailable" };
  }
  return {
    state: cfg.state,
    problems: cfg.problems,
    environment: socEnvironment(),
    endpointHost: cfg.endpoint?.host ?? null,
    https: cfg.endpoint ? cfg.endpoint.protocol === "https:" : null,
    timeoutMs: cfg.timeoutMs,
    outbox,
    process: { ...socMetrics },
  };
}
