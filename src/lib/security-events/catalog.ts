/**
 * The catalogue of security events APORIA reports to SOC-Lite. One entry per event kind: how it is classified for
 * SOC-Lite's detection pipeline (category, outcome, severity), which service it belongs to, its fixed description
 * and the ONLY metadata keys it may carry. Anything not listed here is dropped by the producer.
 *
 * Classification rules come from SOC-Lite's contract (docs/SOC-LITE-INTEGRATION.md section 4):
 *  - authentication + failure feeds the failed-login rules: use it only for a wrong credential;
 *  - authentication + success feeds login rules: never use it for registration or password changes;
 *  - a denial is a non-authentication event, outcome failure, with "denied" in the action;
 *  - everything else is stored and searchable.
 */
export type Category = "authentication" | "web" | "system" | "other";
export type Outcome = "success" | "failure" | "unknown";
export type Severity = "info" | "low" | "medium" | "high" | "critical";
export type SourceApp = "aporia-web" | "aporia-admin";

/** s = short text, n = finite number, b = boolean, l = short list of short texts */
export type MetaType = "s" | "n" | "b" | "l";

export type EventDef = {
  action: string;
  category: Category;
  outcome: Outcome;
  severity: Severity;
  /** Severities a caller may raise this event to. */
  raiseTo?: readonly Severity[];
  sourceApp: SourceApp;
  /** Fixed sentence. Never built from user input, so it cannot carry personal data or injected text. */
  description: string;
  /** Event-specific metadata (common keys such as username/environment are added by the producer). */
  meta: Record<string, MetaType>;
};

export const EVENT_KINDS = [
  "login_succeeded",
  "login_failed",
  "account_registered",
  "email_verified",
  "email_verification_failed",
  "password_reset_requested",
  "password_reset_completed",
  "password_reset_failed",
  "auth_rate_limited",
  "admin_access_denied",
  "admin_action_denied",
  "customer_resource_access_denied",
  "admin_action",
  "checkout_failed",
  "checkout_flagged",
  "inventory_manipulation_attempt",
  "order_transition_rejected",
  "integration_check",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const EVENT_CATALOG: Record<EventKind, EventDef> = {
  login_succeeded: { action: "login", category: "authentication", outcome: "success", severity: "info", sourceApp: "aporia-web", description: "Customer sign-in succeeded", meta: {} },
  login_failed: { action: "login", category: "authentication", outcome: "failure", severity: "low", sourceApp: "aporia-web", description: "Customer sign-in failed: wrong email or password", meta: {} },
  account_registered: { action: "account_registered", category: "other", outcome: "success", severity: "info", sourceApp: "aporia-web", description: "New customer account registered", meta: { email_domain: "s", marketing_opt_in: "b" } },
  email_verified: { action: "email_verified", category: "other", outcome: "success", severity: "info", sourceApp: "aporia-web", description: "Customer email address verified", meta: {} },
  email_verification_failed: { action: "email_verification_failed", category: "other", outcome: "failure", severity: "low", sourceApp: "aporia-web", description: "Email verification link was invalid, expired or already used", meta: {} },
  password_reset_requested: { action: "password_reset_requested", category: "authentication", outcome: "unknown", severity: "info", sourceApp: "aporia-web", description: "Password reset requested", meta: { delivery: "s" } },
  password_reset_completed: { action: "password_reset_completed", category: "other", outcome: "success", severity: "info", sourceApp: "aporia-web", description: "Password reset completed and other sessions ended", meta: {} },
  password_reset_failed: { action: "password_reset_failed", category: "other", outcome: "failure", severity: "low", sourceApp: "aporia-web", description: "Password reset link was invalid or expired", meta: {} },
  auth_rate_limited: { action: "auth_rate_limited", category: "web", outcome: "failure", severity: "medium", sourceApp: "aporia-web", description: "Authentication request refused: rate limit exceeded", meta: { endpoint: "s" } },
  admin_access_denied: { action: "admin_access_denied", category: "web", outcome: "failure", severity: "medium", sourceApp: "aporia-admin", description: "Signed-in non-staff user requested an admin page", meta: { role: "s", permission: "s" } },
  admin_action_denied: { action: "admin_action_denied", category: "web", outcome: "failure", severity: "medium", sourceApp: "aporia-admin", description: "Administrative action refused: missing sign-in or permission", meta: { permission: "s", role: "s" } },
  customer_resource_access_denied: { action: "customer_resource_access_denied", category: "web", outcome: "failure", severity: "medium", sourceApp: "aporia-web", description: "Customer requested a resource that belongs to another customer", meta: { resource: "s", owner_differs: "b" } },
  admin_action: { action: "admin_action", category: "system", outcome: "success", severity: "info", raiseTo: ["low", "medium", "high"], sourceApp: "aporia-admin", description: "Privileged administrative change committed", meta: { audit_action: "s", entity: "s", entity_ref: "s", actor_role: "s" } },
  checkout_failed: { action: "checkout_failed", category: "other", outcome: "failure", severity: "low", sourceApp: "aporia-web", description: "Order was not placed", meta: { order_ref: "s", item_count: "n" } },
  checkout_flagged: { action: "checkout_flagged", category: "other", outcome: "unknown", severity: "medium", sourceApp: "aporia-web", description: "Checkout flagged by APORIA's own checks", meta: { signals: "l", failures_in_window: "n", window_minutes: "n", order_ref: "s", order_total_minor: "n", currency: "s", account_age_minutes: "n", item_count: "n" } },
  inventory_manipulation_attempt: { action: "inventory_manipulation_attempt", category: "other", outcome: "failure", severity: "medium", sourceApp: "aporia-web", description: "Cart request with an impossible quantity was submitted", meta: { sku: "s", requested_quantity: "n", max_per_line: "n" } },
  order_transition_rejected: { action: "order_transition_rejected", category: "other", outcome: "failure", severity: "low", raiseTo: ["medium"], sourceApp: "aporia-web", description: "Order status change was refused", meta: { order_ref: "s", from_status: "s", to_status: "s", actor_kind: "s" } },
  integration_check: { action: "integration_check", category: "system", outcome: "success", severity: "info", sourceApp: "aporia-admin", description: "APORIA to SOC-Lite connectivity check", meta: {} },
};
