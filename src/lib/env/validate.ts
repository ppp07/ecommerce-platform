/**
 * Central environment validation (Day 39, F2/F3). PURE: takes an environment object, touches nothing global, so it is
 * unit-tested directly and can run anywhere. Server code only; see ./index.ts for the cached runtime accessor.
 *
 * Rules of this module:
 *  - an issue names the VARIABLE and the PROBLEM, never the value (a bad value may be a secret);
 *  - nothing here is read by browser code; the only browser-exposed variable is NEXT_PUBLIC_SITE_URL (a public URL);
 *  - `next build` does not call it: a production build must not need runtime configuration (see docs/DAY-39-REPORT.md).
 *
 * Modes (derived, never configured):
 *  - "development"      NODE_ENV is not "production" (dev server, unit tests). Nothing is required; values that ARE set
 *                       must still be well formed.
 *  - "local-production" a production build served from a loopback address with no Vercel environment (CI, `pnpm start`,
 *                       Playwright). HTTP on loopback is allowed. Secrets must still be real (32+ characters).
 *  - "production"       everything else with NODE_ENV=production. Strict: HTTPS everywhere, mandatory configuration,
 *                       no development defaults.
 */
export type Env = Record<string, string | undefined>;
export type EnvMode = "development" | "local-production" | "production";
export type EnvIssue = { name: string; problem: string };

export type AuthSettings = {
  /** Public origin of the site as Better Auth sees it. `undefined` only in development (inferred from the request). */
  baseURL: string | undefined;
  /** `Secure` cookies and the `__Secure-` prefix. Always true in production except on loopback. */
  useSecureCookies: boolean;
  /** Extra origins allowed to call the auth API (the base URL is always trusted). Origins only, validated. */
  trustedOrigins: string[];
};

export type ResolvedEnv = {
  mode: EnvMode;
  auth: AuthSettings;
  database: { url: string | undefined; poolMax: number };
  siteUrl: string;
  email: "resend" | "none";
};

export type ValidationResult = { ok: boolean; issues: EnvIssue[]; warnings: EnvIssue[]; value: ResolvedEnv };

export class EnvValidationError extends Error {
  constructor(public readonly issues: EnvIssue[]) {
    super(`Invalid environment configuration (${issues.length}):\n${issues.map((i) => `  - ${i.name}: ${i.problem}`).join("\n")}`);
    this.name = "EnvValidationError";
  }
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const DEV_SECRET_MARKERS = /^(dev-only|e2e-only)|change-?me|replace-?me|placeholder|example|your[-_]?secret|secret[-_]?here/i;
/** A NEXT_PUBLIC_ name containing one of these would publish a secret to every browser. */
const SECRETISH = /(SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE|API_?KEY|CREDENTIAL|DATABASE|DB_URL)/i;
const DEFAULT_SITE_URL = "http://localhost:3000";
const DEFAULT_POOL_MAX = 10;

const clean = (v: string | undefined) => (v ?? "").trim();

/** An http(s) origin: no credentials, no path beyond "/", no query or fragment. Returns null when it is anything else. */
function parseOrigin(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password || u.search || u.hash) return null;
  if (u.pathname !== "/" && u.pathname !== "") return null;
  return u;
}

const isLoopback = (u: URL) => LOOPBACK.has(u.hostname);

/** The mode, from the environment alone. Exported so callers (and tests) agree with the validator. */
export function envMode(env: Env): EnvMode {
  if (env.NODE_ENV !== "production") return "development";
  const url = authUrlCandidate(env);
  const origin = url ? parseOrigin(url) : null;
  // Loopback only counts as "local" when we are certainly not on Vercel: VERCEL_ENV is always set there.
  if (origin && isLoopback(origin) && !clean(env.VERCEL_ENV)) return "local-production";
  return "production";
}

/**
 * Which URL the auth layer should treat as the site origin.
 * BETTER_AUTH_URL wins. `VERCEL_URL` (the per-deployment host, NOT the custom domain) is used only for Vercel
 * PREVIEW deployments; it is never a fallback for production, where it would put email links and Origin checks on the
 * wrong host and silently succeed.
 */
function authUrlCandidate(env: Env): string | undefined {
  const explicit = clean(env.BETTER_AUTH_URL);
  if (explicit) return explicit;
  if (clean(env.VERCEL_ENV) === "preview" && clean(env.VERCEL_URL)) return `https://${clean(env.VERCEL_URL)}`;
  return undefined;
}

export function validateEnv(env: Env): ValidationResult {
  const issues: EnvIssue[] = [];
  const warnings: EnvIssue[] = [];
  const bad = (name: string, problem: string) => issues.push({ name, problem });
  const warn = (name: string, problem: string) => warnings.push({ name, problem });

  const mode = envMode(env);
  const production = mode !== "development";
  const strict = mode === "production";
  const vercelEnv = clean(env.VERCEL_ENV);

  /* ---- Browser-exposed variables: only a public URL may carry the NEXT_PUBLIC_ prefix ---- */
  for (const name of Object.keys(env)) {
    if (name.startsWith("NEXT_PUBLIC_") && name !== "NEXT_PUBLIC_SITE_URL" && SECRETISH.test(name)) {
      bad(name, "looks like a secret but NEXT_PUBLIC_ variables are published to every browser; remove the prefix");
    }
  }

  /* ---- Site URL (browser-exposed, public) ---- */
  let siteUrl = DEFAULT_SITE_URL;
  const rawSite = clean(env.NEXT_PUBLIC_SITE_URL);
  if (rawSite) {
    const u = parseOrigin(rawSite);
    if (!u) bad("NEXT_PUBLIC_SITE_URL", "must be an http(s) origin such as https://example.com (no credentials, path, query or fragment)");
    else {
      siteUrl = u.origin;
      if (strict && u.protocol !== "https:") bad("NEXT_PUBLIC_SITE_URL", "must be https:// in production");
      if (strict && isLoopback(u)) bad("NEXT_PUBLIC_SITE_URL", "must be the public site address, not a loopback address, in production");
    }
  } else if (strict && vercelEnv !== "preview") {
    // Previews have a per-deployment host, so a fixed canonical URL cannot be required there (the auth base URL falls back to VERCEL_URL).
    bad("NEXT_PUBLIC_SITE_URL", "is required in production (canonical site URL; it must also be present when the app is built)");
  }

  /* ---- Database ---- */
  const dbUrl = clean(env.DATABASE_URL) || undefined;
  if (dbUrl) {
    let ok = false;
    try {
      const u = new URL(dbUrl);
      ok = (u.protocol === "postgresql:" || u.protocol === "postgres:") && Boolean(u.hostname);
    } catch {
      ok = false;
    }
    if (!ok) bad("DATABASE_URL", "must be a postgresql:// connection URL");
  } else if (strict) {
    bad("DATABASE_URL", "is required in production (the storefront never serves seed data from a production server)");
  }
  let poolMax = DEFAULT_POOL_MAX;
  const rawPool = clean(env.DATABASE_POOL_MAX);
  if (rawPool) {
    const n = Number(rawPool);
    if (!Number.isInteger(n) || n < 1 || n > 100) bad("DATABASE_POOL_MAX", "must be a whole number from 1 to 100");
    else poolMax = n;
  }

  /* ---- Authentication ---- */
  const secret = clean(env.BETTER_AUTH_SECRET);
  if (production) {
    if (secret.length < 32) bad("BETTER_AUTH_SECRET", "is required in production and must be at least 32 characters");
    else if (strict && DEV_SECRET_MARKERS.test(secret)) bad("BETTER_AUTH_SECRET", "looks like a development or placeholder value; generate a random one (for example `openssl rand -base64 32`)");
  } else if (secret && secret.length < 32) {
    bad("BETTER_AUTH_SECRET", "when set, must be at least 32 characters");
  }

  const candidate = authUrlCandidate(env);
  let baseURL: string | undefined;
  if (candidate) {
    const u = parseOrigin(candidate);
    const name = clean(env.BETTER_AUTH_URL) ? "BETTER_AUTH_URL" : "VERCEL_URL";
    if (!u) bad(name, "must be an http(s) origin such as https://example.com (no credentials, path, query or fragment)");
    else {
      baseURL = u.origin;
      if (production && u.protocol !== "https:" && mode !== "local-production") bad(name, "must be https:// in production (plain http is accepted only for a loopback address with no Vercel environment)");
      if (vercelEnv === "production" && isLoopback(u)) bad(name, "must be the public site address, not a loopback address, on a Vercel production deployment");
    }
  } else if (production) {
    bad(
      "BETTER_AUTH_URL",
      vercelEnv === "preview" ? "is required in production (VERCEL_URL was expected on a preview deployment but is missing)" : "is required in production: cookies, Origin checks and email links all depend on it",
    );
  }

  const trusted: string[] = [];
  const rawTrusted = clean(env.AUTH_TRUSTED_ORIGINS);
  if (rawTrusted) {
    for (const entry of rawTrusted.split(",").map((s) => s.trim()).filter(Boolean)) {
      if (entry.includes("*")) {
        // Wildcards would trust every subdomain (takeover and shared-hosting risk). Development convenience only.
        if (production) bad("AUTH_TRUSTED_ORIGINS", "wildcard entries are not allowed in production; list each origin explicitly");
        else trusted.push(entry);
        continue;
      }
      const u = parseOrigin(entry);
      if (!u) bad("AUTH_TRUSTED_ORIGINS", "every entry must be an http(s) origin such as https://example.com");
      else if (strict && u.protocol !== "https:") bad("AUTH_TRUSTED_ORIGINS", "every entry must be https:// in production");
      else trusted.push(u.origin);
    }
  }

  // Vercel preview: the branch alias (stable per branch) is a second host for the same deployment, so trust it as an origin.
  // Only on previews, only https, and only a bare host (validated), never a wildcard.
  const branchHost = clean(env.VERCEL_BRANCH_URL);
  if (vercelEnv === "preview" && branchHost) {
    const u = parseOrigin(`https://${branchHost}`);
    if (u && !trusted.includes(u.origin)) trusted.push(u.origin);
    else if (!u) warn("VERCEL_BRANCH_URL", "is not a valid host name; the branch alias was not added to the trusted origins");
  }

  // Secure cookies: on whenever the site is https; in production they are on unless the site is a loopback address.
  const useSecureCookies = production ? mode !== "local-production" || Boolean(baseURL?.startsWith("https://")) : Boolean(baseURL?.startsWith("https://"));

  /* ---- Email (feature-dependent) ---- */
  const resendKey = clean(env.RESEND_API_KEY);
  const emailFrom = clean(env.EMAIL_FROM);
  if (emailFrom && !/^(?:[^<>\r\n]+<)?[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>?$/.test(emailFrom)) bad("EMAIL_FROM", "must be an address such as orders@example.com or Name <orders@example.com>");
  if (Boolean(resendKey) !== Boolean(emailFrom)) {
    const missing = resendKey ? "EMAIL_FROM" : "RESEND_API_KEY";
    if (production) bad(missing, "is required when its counterpart is set: real delivery needs both RESEND_API_KEY and EMAIL_FROM");
    else warn(missing, "is missing, so emails will go to the development outbox instead of being sent");
  }
  const email: ResolvedEnv["email"] = resendKey && emailFrom ? "resend" : "none";
  if (strict && email === "none") warn("RESEND_API_KEY", "not configured: verification and password-reset emails will not be delivered (no real delivery is claimed)");
  if (strict && clean(env.EMAIL_OUTBOX) === "1") bad("EMAIL_OUTBOX", "must not be 1 in production: it writes verification links to local files instead of sending them");

  /* ---- SOC-Lite (feature-dependent; fail-open at runtime, strict about misconfiguration here) ---- */
  const socOff = ["0", "false", "off", "no"].includes(clean(env.SOC_LITE_ENABLED).toLowerCase());
  const socUrl = clean(env.SOC_LITE_URL);
  const socKey = clean(env.SOC_LITE_API_KEY);
  if (!socOff && (socUrl || socKey)) {
    if (!socUrl) bad("SOC_LITE_URL", "is required when SOC_LITE_API_KEY is set (or set SOC_LITE_ENABLED=0)");
    if (!socKey) bad("SOC_LITE_API_KEY", "is required when SOC_LITE_URL is set (or set SOC_LITE_ENABLED=0)");
    if (socUrl) {
      const u = parseOrigin(socUrl) ?? safeUrl(socUrl);
      if (!u) bad("SOC_LITE_URL", "must be an http(s) URL without credentials");
      else if (u.username || u.password) bad("SOC_LITE_URL", "must not contain credentials");
      else if (strict && u.protocol !== "https:" && !isLoopback(u)) bad("SOC_LITE_URL", "must be https:// in production");
    }
    if (strict && socUrl && socKey && clean(env.SOC_PSEUDONYM_SECRET).length < 32) {
      bad("SOC_PSEUDONYM_SECRET", "is required (32+ characters) in production when SOC-Lite reporting is on; changing it later changes every account handle");
    }
  }
  const cron = clean(env.CRON_SECRET);
  if (cron && cron.length < 16) (strict ? bad : warn)("CRON_SECRET", "must be at least 16 characters, otherwise the outbox drain endpoint stays disabled");

  return {
    ok: issues.length === 0,
    issues,
    warnings,
    value: { mode, auth: { baseURL, useSecureCookies, trustedOrigins: trusted }, database: { url: dbUrl, poolMax }, siteUrl, email },
  };
}

function safeUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}

/** Throws {@link EnvValidationError} (names and problems only) or returns the resolved, typed configuration. */
export function resolveEnv(env: Env): ValidationResult {
  const r = validateEnv(env);
  if (!r.ok) throw new EnvValidationError(r.issues);
  return r;
}
