# Day 24: integration validation and e-commerce detection coverage

Day 23 delivered APORIA's security events to SOC-Lite. Day 24 checks that SOC-Lite can *do something useful* with them,
and adds the small set of detection rules that was justified. The rules live in SOC-Lite (branch
`feat/day-24-ecommerce-detections`); this repository holds the end-to-end proof and the reproduction steps.

- Coverage matrix, rule thresholds, severity, rationale and false-positive notes: SOC-Lite `docs/ecommerce-detection-coverage.md`.
- Evidence from the run described here: SOC-Lite `docs/ecommerce-e2e-validation.md`.
- Event catalogue and how each event maps to rules: `docs/SOC-LITE-INTEGRATION.md` section 4.2.
- Wire contract (still the Day 20 contract, extended additively): SOC-Lite `docs/ecommerce-integration-contract.md`.

APORIA's producer, outbox, event names and payload shape are unchanged by Day 24. The only code added here is test code.

## What was added in this repository

| File | Purpose |
|---|---|
| `tests/helpers/soc-real.ts` | Helpers for tests against a real, isolated SOC-Lite: reads secrets from files (never printed), logs in as the throwaway admin, waits for events to be searchable, runs detection, finds the alerts for one account or address, stops and starts the throwaway backend. |
| `tests/journeys/soc-detection-e2e.spec.ts` | Ten serial scenarios: real browser behaviour, real delivery, real SOC-Lite detection. Skipped unless `PW_SOC_E2E=1`. |
| `tests/journeys/soc-e2e.spec.ts` | One expectation changed: the endpoint host in the health check now follows `SOC_E2E_URL` instead of the hard-coded default port. Nothing else. |

## The ten scenarios

1. Ordinary behaviour (register, verify, one typo, login, one refused checkout, then a successful one) raises no e-commerce alert.
2. Three refused checkouts raise one low `ecommerce.checkout_failure_burst`; three more grow the *same* alert to medium; APORIA's own repeated-failure flag is not alerted a second time.
3. Two accounts behind one address, two refusals each, raise nothing (no cross-account counting).
4. A large first order from a brand-new account raises a medium `ecommerce.checkout_flagged`.
5. One impossible cart quantity is quiet; three raise a low `ecommerce.inventory_manipulation`; the cart is never changed.
6. Two admin-area refusals are quiet; three raise `ecommerce.admin_access_abuse`; three requests for another customer's order raise `ecommerce.resource_access_probing`; the account's alerts open one incident; the evidence never names the foreign record.
7. Three refused order-status changes raise a low `ecommerce.order_transition_abuse`.
8. Twelve wrong-password sign-ins from one address (5 refused as 401, the rest 429) raise `ecommerce.auth_rate_limit_abuse` and the existing `auth.repeated_failed_login`.
9. With SOC-Lite stopped, checkout failures and admin refusals queue in the outbox and the storefront keeps working; after restart they are delivered, stored once and detected once each.
10. A privacy scan of every stored event, alert (list and detail), incident, the SOC-Lite log and APORIA's server log finds no email address, password, cookie name, ingest key or cron secret.

The six Day 23 tests (`soc-e2e.spec.ts`) are run on the same stack for invalid and missing keys, duplicate delivery and mixed batches.

## What it found

The run found one defect that no in-memory test could: SOC-Lite's detection scan reads events through a projection that
lists the `metadata` fields rules may see, and the new `reason` field was missing from it, so APORIA's repeated-failure flag
was alerted on top of the failures it summarises. Fixed in SOC-Lite with a regression test that goes through ingest, MongoDB
and detection.

## Results

| Check | Result |
|---|---|
| Real SOC-Lite, `soc-detection-e2e` | 10 passed |
| Real SOC-Lite, `soc-e2e` (Day 23) | 6 passed |
| `pnpm typecheck`, `pnpm lint` | clean |
| `pnpm test:db` | 56 passed |
| `pnpm test:soc` (mock receiver) | 6 passed |
| `pnpm test:journeys` | 57 passed, 22 skipped (the opt-in real-SOC and mock-receiver specs, which need their own flags) |
| `pnpm test:e2e` | 127 passed, 5 skipped (unchanged by Day 24) |

## Reproduce

Everything below uses throwaway infrastructure. Do not point it at a real SOC-Lite, a real key or the production database.
APORIA must use its development database branch (the existing guard enforces this).

1. **Build the SOC-Lite backend from the branch under its own tag**, so running SOC-Lite images are never overwritten:
   `docker build -t aporia-d24-backend:test ~/Projects/soc-lite/backend`.
2. **Start a separate compose project** with generated secrets in a private temporary directory (`umask 077`), a compose
   override naming that tag for `backend`, and an unused `FRONTEND_PORT`:

   ```bash
   cd ~/Projects/soc-lite
   D=/tmp/aporia-d24; umask 077; mkdir -p $D
   # stack.env: MONGO_INITDB_ROOT_USERNAME/PASSWORD, MONGO_APP_USERNAME/PASSWORD, MONGO_APP_DB, SOC_JWT_SECRET,
   #            SOC_ENVIRONMENT=development, SOC_DETECTION_INTERVAL_SECONDS=0, FRONTEND_PORT=18091 (random values)
   printf 'services:\n  backend:\n    image: aporia-d24-backend:test\n' > $D/override.yml
   P=(docker compose -p aporia-d24-e2e -f docker-compose.yml -f $D/override.yml --env-file $D/stack.env)
   "${P[@]}" up -d --no-build
   ```

3. **Create the administrator** (the CLI prompts for the password and its confirmation, so send it on two lines), log in at
   `/api/v1/auth/login`, create source `aporia-test` with `allowed_apps = ["aporia-web", "aporia-admin"]` and one ingest key.
   Write the key, the admin password and a random cron secret to files in the private directory. Never print them.
4. **Build and start APORIA by hand** on port 3100 (stop anything else on 3100 first; kill only your own process by PID):

   ```bash
   BETTER_AUTH_SECRET=$(openssl rand -hex 32) pnpm build
   BETTER_AUTH_SECRET=$(openssl rand -hex 32) BETTER_AUTH_URL=http://localhost:3100 \
   SOC_LITE_URL=http://127.0.0.1:18091 SOC_LITE_API_KEY="$(cat $D/ingest.key)" SOC_LITE_ENV=test \
   CRON_SECRET="$(cat $D/cron.secret)" EMAIL_OUTBOX=1 pnpm exec next start -p 3100 > $D/server.log 2>&1 &
   ```

5. **Run the specs.** Never use `pnpm test:journeys` or the Playwright web server while a hand-started server is on 3100.

   ```bash
   PW_SOC_E2E=1 SOC_E2E_URL=http://127.0.0.1:18091 SOC_E2E_ADMIN_FILE=$D/admin.pw SOC_E2E_KEY_FILE=$D/ingest.key \
   SOC_E2E_CRON_FILE=$D/cron.secret SOC_E2E_SERVER_LOG=$D/server.log SOC_E2E_ENV_FILE=$D/stack.env \
   SOC_E2E_DIR=$HOME/Projects/soc-lite SOC_E2E_PROJECT=aporia-d24-e2e \
   pnpm exec playwright test --project=journeys soc-detection-e2e soc-e2e.spec
   ```

6. **Tear down only what you created:** stop your APORIA server by PID, `"${P[@]}" down -v` (removes only that project),
   `docker rmi aporia-d24-backend:test`, delete the private directory. Never use a broad Docker prune.

SOC-Lite's own tests need a MongoDB: `TEST_MONGODB_URI=mongodb://127.0.0.1:<port> .venv/bin/pytest`. The Docker VM may be
small (about 4 GB); if MongoDB is killed for memory during the full integration suite, run it in chunks of files and
restart the throwaway Mongo between them.

## Limitations

- SOC-Lite rules see only a few `metadata` fields. `admin_action` volume (an abusive or compromised administrator) cannot
  be detected until SOC-Lite exposes `audit_action`; it is stored and searchable only.
- Registration, verification and password-reset events have no rule of their own: abuse of those endpoints surfaces as
  `auth_rate_limited`.
- Rules group by the pseudonymous handle (an `acct-` value). SOC-Lite cannot resolve a handle to a person; the APORIA team
  can. An attacker rotating accounts from one address is visible only to per-address rules.
- All rules are alert-only. Nothing is blocked, locked or changed automatically; recommendations are advisory.
- The end-to-end proof needs a SOC-Lite build containing the Day 24 rules; an older SOC-Lite still stores the events and
  runs its original rules.
