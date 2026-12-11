# Day 25: controlled attack simulation against APORIA

Everything here ran against the local APORIA production build and an isolated, throwaway SOC-Lite stack on localhost, using synthetic accounts and addresses. Nothing left the machine, no public or third-party target was touched, and no defensive action was automated (every response stays advisory).

Machine-readable results: [`day-25-evidence/results.json`](day-25-evidence/results.json). Generated tables and per-scenario control checks: [`day-25-evidence/results-summary.md`](day-25-evidence/results-summary.md). Screenshots: `day-25-evidence/0*.png`.

## 1. Executive summary

18 scenarios ran (run `d25-mxh8x2e9`, 5.9 minutes, all assertions green):

| Outcome | Count | Scenarios |
|---|---|---|
| DETECTED | 13 | A1 A2 B1 B2 C1 D1 D2 E1 F1 G1 V1 V2 S1 |
| BLOCKED BY APPLICATION | 1 | V3 (anonymous scanning is stopped at the proxy and deliberately not reported) |
| NOT DETECTED | 1 | L1 (failed sign-ins spread over several addresses): a real, documented gap |
| CLEAN (benign, no alert) | 3 | N1 N2 N3 |
| NOT TESTED | 5 | T1-T5 catalogued with reasons (section 14) |

Every attack was refused by the application itself (404, 401/429, server-side validation); no scenario changed stock, orders, roles or carts. Zero false positives across all runs. Detection thresholds were not changed to make anything pass. The one scenario the default rules cannot see (L1) is reported as NOT DETECTED, not hidden.

## 2. Environment and architecture

- APORIA: Next.js production build on port 3100, Postgres (Neon dev branch), events reported through the Day 23 outbox and drained by `POST /api/internal/soc/drain`.
- SOC-Lite: Day 24 `main` (`83bdfa9`), built into a private image and run as its own compose project with its own MongoDB. 22 detection rules, all defaults. Detection was on demand (`POST /detection/run`) for correctness runs and automatic (15 s interval) for the latency run.
- No SOC-Lite code changed on Day 25, so there is no SOC-Lite branch. The APORIA work is stacked on `feat/day-24-detection-validation` because APORIA PR #5 is not merged yet.
- Framework: `tests/attack-sim/` (types, runner, scenarios, synthetic events, report generator), `tests/journeys/attack-simulation.spec.ts`, `tests/journeys/attack-ui-analyst.spec.ts`.

## 3. Scenario catalogue

| ID | Category | Kind | What the attacker does | Real app behaviour used |
|---|---|---|---|---|
| A1 | Authentication | attack | 12 wrong passwords, one account | real sign-in + real rate limiter |
| A2 | Authentication | attack | 10 wrong passwords over two limiter windows, then the right one | real sign-in |
| B1 | Authorization | attack | customer requests `/admin` 10 times | real route guard |
| B2 | Authorization | attack | customer replays an admin stock-adjust request 3 times | real server action, captured from a real admin |
| C1 | Authorization | attack | customer opens another customer's order 3 times | real order page |
| D1 | Checkout | attack | 3 checkouts with a manipulated total, then a genuine checkout | real server action replayed |
| D2 | Checkout | attack | ₹60,000 first order from a brand-new account | real checkout |
| E1 | Inventory | attack | 5 impossible add-to-cart quantities | real action, tampered |
| F1 | Orders | attack | valid cancel, then the same request replayed 3 times | real cancel action |
| G1 | Correlation | attack | one account: admin + foreign order + checkout probes; bystander on same address; duplicate delivery | all real |
| V1 | Evasion | evasion | one account from 3 addresses | real |
| V2 | Evasion | evasion | 3 accounts from 1 address | real |
| V3 | Evasion | evasion | anonymous `/admin` scanning | real |
| L1 | Evasion | limitation | 6 wrong passwords, 2 from each of 3 addresses | real |
| S1 | Delivery | synthetic | delayed, out-of-order, duplicate events | **labelled SYNTHETIC events** through real ingestion |
| N1-N3 | Benign | negative | normal sign-in/typo, shopping + one price change + cancel, valid admin stock change | real |

S1 is the only synthetic scenario: delay and reordering cannot be produced through the real app. Its events carry `[SYNTHETIC <run>]` in the description, `<run>-syn-<n>` request ids and `environment: test`.

## 4. Methodology

Each scenario gets fresh synthetic identities (unique address from a reserved range, new `@aporia-test.example` accounts, new products). It drives the real application, waits until the expected events are visible in SOC-Lite, runs detection, then reads alerts, events and incidents through the API. Status is computed from expected-versus-actual alerts, never from an HTTP response. Every scenario also checks that the application control held (e.g. 404 for every probe, order unchanged, stock unchanged). Bounds: at most 60 requests per scenario, 100 ms minimum gap, and pauses to stay under APORIA's own limiter (A2). Cleanup removes only this run's test rows (`cleanupTestData`). Re-running is safe: all identities are unique per run, and the suite was run several times against the same stack without cross-run interference.

Threshold behaviour was probed directly: B1, C1, E1, F1 and S1 first assert **no alert one event below the threshold**, then fire at it, then (B1, E1) escalate.

## 5. Expected detections / 6. Actual detections / 7. Severity

| ID | Expected | Actual | Match |
|---|---|---|---|
| A1 | `auth.repeated_failed_login` low ×5; `ecommerce.auth_rate_limit_abuse` low ×7 | same | yes |
| A2 | `auth.repeated_failed_login` medium ×10; `auth.success_after_failures` high ≥10 | medium ×10; high ×11 | yes |
| B1 | `admin_access_abuse` medium at 3 (none at 2), high at 10; `access.repeated_denied` low ×10 | same | yes |
| B2 | `admin_access_abuse` medium ×3 | same | yes |
| C1 | `resource_access_probing` medium ×3 (none at 2) | same | yes |
| D1 | `checkout_failure_burst` low ×3; no `checkout_flagged` double alert; no new alert after recovery | same | yes |
| D2 | `checkout_flagged` medium ×1 | same | yes |
| E1 | `inventory_manipulation` low at 2 (none at 1), medium at 5 | same | yes |
| F1 | `order_transition_abuse` low ×3 (none for the valid cancel or at 2) | same | yes |
| G1 | three alerts for the attacker, one incident (3 alerts), none for the bystander | same | yes |
| V1 | one `checkout_failure_burst` medium ×6 spanning 3 addresses; `auth.multiple_source_ips` medium | same | yes |
| V2 | per-address `auth.repeated_failed_login` low ×5; no checkout alert | same | yes |
| V3 | no event, no alert | same | yes |
| L1 | (an analyst would want an alert) | none | **gap** |
| S1 | `checkout_failure_burst` low ×3 after out-of-order arrival; duplicates change nothing | same | yes |
| N1-N3 | no alert | no alert | yes |

Severities come from SOC-Lite's own tiers; none were tuned.

## 8. Evidence quality

Alert details show a plain-language title ("3 refused administrative requests for account acct-…"), the severity tier and why, first/last seen, event count, source address, the pseudonymous handle with an explanation that an `acct-` name is never an email address, the linked incident, linked evidence events, and an advisory next step ("Confirm the account's role, review its other recent activity… Nothing is locked automatically."). `03-alert-detail.png` shows this. No email address, password, token, cookie or API key appears in alerts, events or the results file (scanned by the analyst-UI spec and by grep). Alert evidence for foreign-order probing does not name the order id (C1).

## 9. Detection latency

- On demand (delivery + one detection run, measured from the end of the attack): 0.4 s to 3.5 s across scenarios (A1 1.1 s, B1 3.5 s because 10 events must flush, most others about 0.5 to 1.3 s).
- Automatic detection with the interval set to 15 s (three runs, no explicit detection call): the alert appeared after 1.1 s, 15.4 s and 14.4 s. Latency is therefore bounded by the detection interval plus delivery. The product default is 60 s, so expect up to about a minute.
- APORIA delivers from its outbox right after the request; a SOC-Lite outage only delays delivery (Day 24 verified recovery).

## 10. False positives

None. N1-N3 (benign sign-in with one typo, normal shopping with one price change and a valid cancellation, a valid admin stock change) raised no alert, and no attack scenario raised an alert for an actor other than the attacker. D1 confirmed that APORIA's own repeated-failure flag is not alerted a second time and that a legitimate checkout after failures adds nothing. `admin_action` from N3 is stored as an event but, by design, has no rule.

## 11. False negatives and gaps

- **L1 (NOT DETECTED):** failed sign-ins for one account split 2/2/2 over three addresses stay under the per-address threshold (5 in 5 minutes). The long-horizon account-level rules are off by default and need at least 20 failures. A real attacker with a handful of addresses evades the default sign-in rules.
- **V3:** anonymous scanning of `/admin` is stopped at the proxy and not reported, so SOC-Lite has no visibility of it.
- Ordinary add-to-cart, browsing and successful purchases are not reported at all.

## 12. Incident correlation

G1: three alerts for one account (admin refusals, foreign-order probing, checkout failures) were grouped into exactly one incident with `alert_count` 3; the bystander on the same address was in no incident and had no alert. Incidents were requested explicitly (`POST /incidents/correlate`) only in G1, so other single-alert scenarios show none; a single medium alert does not form one by design. Duplicate delivery (14 re-sent events) was answered as 14 duplicates, nothing stored twice, and alert ids and counts did not change.

## 13. Security controls that prevented the actions

404 for every `/admin` and foreign-order request; 401 then 429 from the sign-in limiter (5 per minute per address); server-side recomputation refusing manipulated totals; server-side quantity validation; role check refusing forged admin stock changes; order state machine keeping a cancelled order cancelled with stock restored exactly once; proxy gate for anonymous `/admin`.

## 14. Known limitations

- No cross-account or distributed correlation: e-commerce rules never combine accounts or addresses beyond one handle. (Day 26 refinement: that holds for alerts. Incident grouping can link different accounts that share a source address; see `DAY-26-INCIDENT-LIFECYCLE-VALIDATION.md`, scenario D.) We do not claim detection of coordinated multi-account attacks (T4).
- One account over many addresses **is** correlated for checkout failures and multiple-IP sign-ins (V1); failed sign-ins are per address (L1).
- Not tested: T1 abuse by a compromised admin (`admin_action` has no rule), T2 payment fraud and coupons (no such features), T3 session hijack and impossible travel (no events, geo rules off), T4 coordinated distributed attacks, T5 denial of service or real takeover (out of scope).
- Test traffic is distinguishable by source (`aporia-test` source, `environment: test` in event metadata, unique handles and addresses) but the SOC-Lite UI does not surface the environment field. The evidence table's description column clips on a 1440 px viewport. Both are cosmetic; no SOC-Lite change was made.
- Source-address visibility depends on `x-forwarded-for`; the simulation used forwarded addresses.
- SOC-Lite integration job in CI runs near its 30 minute cap (pre-existing); the collector stop-signal and dashboard hour-boundary tests are pre-existing flakes.

## 15. Screenshots and reproducible evidence

`docs/day-25-evidence/`: `01-dashboard.png`, `02-alerts.png`, `03-alert-detail.png`, `04-events.png`, `05-incidents.png`, `06-sources.png`, `results.json`, `results-summary.md`.

### Reproducing

1. Build SOC-Lite's backend under a private tag and start a throwaway compose project with its own Mongo, `SOC_DETECTION_INTERVAL_SECONDS=0`, a created admin (`python -m app.cli create-admin`), a source `aporia-test` and one ingest key; keep the secrets in files, never in the shell history. The Day 24 procedure in `docs/DAY-24-DETECTION-VALIDATION.md` and `docs/SOC-LITE-INTEGRATION.md` applies unchanged.
2. Build APORIA and start it with `next start -p 3100` and the SOC endpoint, key and `CRON_SECRET` pointing at the throwaway stack.
3. Run, with `SOC_E2E_URL`, `SOC_E2E_ADMIN_FILE`, `SOC_E2E_KEY_FILE`, `SOC_E2E_CRON_FILE`, `SOC_E2E_SERVER_LOG`, `SOC_E2E_ENV_FILE`, `SOC_E2E_DIR`, `SOC_E2E_PROJECT` set:
   `pnpm test:attack` (optionally `ATTACK_ONLY=A1,B1`), then `pnpm attack:report`.
   Do not run it while the hand-started server holds port 3100 together with Playwright's own web server.
4. Tear down only your own project (`docker compose -p <project> down -v`, `docker rmi <tag>`), delete the secret files, stop the server.

## Test result summary (Stage 6 regression)

APORIA, on the Day 25 branch: `pnpm lint` clean; `pnpm typecheck` clean; `pnpm test:db` 56 passed; `pnpm test:soc` 6 passed; `pnpm test:journeys` 57 passed, 0 failed, 41 skipped (the real-stack specs, which need the throwaway SOC-Lite); `pnpm test:e2e` 127 passed, 5 skipped. The real-stack suites: `pnpm test:attack` 19 passed (18 scenarios plus the analyst-UI check), also run against the Day 23 and Day 24 specs earlier on the same stack.

SOC-Lite: no code changed on Day 25 (working tree clean at `83bdfa9`, the merged Day 24), so its backend, frontend and build suites were not re-run; they were validated for that commit during Day 24 (full integration suite in memory-bounded chunks, see the Day 24 document).
