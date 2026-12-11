# Final demonstration script: APORIA + SOC-Lite

A practical, repeatable walk-through of the integrated system, about 20 minutes. Everything runs locally against a
**throwaway** SOC-Lite stack with **synthetic** accounts, addresses and products. No real payments, no production email, no
production database, no real credentials. Secrets are generated into private files under a temporary directory and are never
shown; this script never needs you to read or type one.

Two ways to run it: **A. automated** (one command reproduces the whole demo and the screenshots) and **B. live** (you drive
the browser while the attack is triggered by a command). Use A to rehearse, B to present.

## 0. What you need

| Need | Notes |
|---|---|
| Docker (Compose v2), about 4 GB for the Docker VM | the lab starts three small containers |
| Node 22+, pnpm | in `~/Projects/ecommerce-platform` run `pnpm install` once |
| Python 3 | the lab script uses it to register the ingestion source |
| The SOC-Lite checkout at `~/Projects/soc-lite` (set `SOC_DIR` to use another path), on `main` | |
| An APORIA test database | the repository's normal test setup (`docs/DATABASE.md`); the suites create and delete synthetic rows only |

Free ports: `3100` (APORIA) and `18094` (lab SOC-Lite, bound to `127.0.0.1` only). MongoDB is **not** published to the host.

## 1. Start the lab (what to start)

```bash
cd ~/Projects/ecommerce-platform

# 1. Build the SOC-Lite images once, under their own tags (nothing of yours is overwritten).
docker build -t aporia-demo-backend:test  ~/Projects/soc-lite/backend
docker build -t soc-lite-frontend:local   ~/Projects/soc-lite/frontend      # skip if this image already exists

# 2. Start an isolated stack: its own Compose project, network, volumes, admin and ingestion key.
export LAB=/tmp/aporia-demo PROJECT=aporia-demo-e2e FRONTEND_PORT=18094
IMAGE=aporia-demo-backend:test scripts/soc-lab/stack.sh up
#   expected: "stack up: http://127.0.0.1:18094 (project aporia-demo-e2e, files in /tmp/aporia-demo)"

# 3. Build and start APORIA (throwaway auth secret just for this build; the lab script wires the SOC-Lite key).
BETTER_AUTH_SECRET=$(openssl rand -hex 32) BETTER_AUTH_URL=http://localhost:3100 pnpm build
scripts/soc-lab/aporia.sh start
#   expected: "APORIA up: http://localhost:3100"

# 4. Prove the wiring (authenticated ingestion).
SOC_LITE_URL=http://127.0.0.1:$FRONTEND_PORT SOC_LITE_API_KEY="$(cat $LAB/ingest.key)" pnpm soc:check
#   expected: "result: ACCEPTED by SOC-Lite (authentication and schema OK)."
```

`pnpm soc:check` with a deliberately wrong key (for example `SOC_LITE_API_KEY=wrong`) must print
`result: SOC-Lite refused the request (auth_rejected)` and exit with status 1 (pnpm then prints `ELIFECYCLE`; that is expected). Show this once: it demonstrates that ingestion is authenticated.

## 2. Accounts

| Who | Where | How it is created |
|---|---|---|
| SOC-Lite analyst `labadmin` (role admin) | `http://127.0.0.1:18094` | created by `stack.sh up`; the password is in `$LAB/admin.pw` (open it only on your own screen, never in a shared one) |
| Customers and the attacker | APORIA `http://localhost:3100` | the demo creates them and removes them afterwards; each uses an address from the synthetic `10.x.x.x` range sent in `X-Forwarded-For` |

## 3. Automated demo (rehearsal, and the source of the screenshots)

```bash
eval "$(scripts/soc-lab/aporia.sh env)"          # exports URLs and file paths only
PW_FINAL_DEMO=1 pnpm exec playwright test --project=journeys final-demo
```

Expected: **4 passed** in about a minute, and these files appear in `docs/final-evidence/`:
`01-aporia-storefront.png` ... `13-phone-dashboard.png` and `demo-results.json`. The four tests are:

1. **Integration.** A wrong ingestion key is refused (401). A real storefront registration and a failed sign-in are stored in SOC-Lite as `aporia-web` events with a pseudonymous `acct-...` handle and no email, password or token.
2. **Mixed attack, one incident.** One account triggers refused admin pages, probing of another customer's order and manipulated checkouts. SOC-Lite raises three alerts and groups them into one incident. A bystander (one typo) and a normal shopper (an order) raise nothing and are not in the incident.
3. **Analyst UI lifecycle.** Events, alerts, alert detail, then acknowledge, assign, note, investigate, contain, resolve, close and reopen, all through the real SOC-Lite pages; state survives a backend restart.
4. **Dashboard consistency.** Dashboard figures, rules page, filters, empty state and a phone-sized screen agree with the API.

## 4. Live demonstration (what to say and show)

Open two browser windows: APORIA `http://localhost:3100` and SOC-Lite `http://127.0.0.1:18094` (sign in as `labadmin`).
SOC-Lite keeps its session in memory: **navigate with the sidebar, do not reload the page** (a reload signs you out).

### Step 1. Normal customer activity (APORIA)
1. Register a customer (any `@example.com` address), then verify the email. Nothing is mailed: with `EMAIL_OUTBOX=1` each message is written to `.data/outbox/` in the repository (git-ignored). The browser inbox `/dev/outbox` returns 404 on a production build (`next start`), so open the newest file in `.data/outbox/` and follow its verification link, or, for a fully clickable inbox, run the demo with `pnpm dev` instead (`docs/EMAIL.md`). The automated demo reads the same files for you.
2. Browse the catalogue, add a product to the cart, change the quantity, add another to the wishlist, check out with the **test checkout** (no payment), open **Account → Orders**, sign out and sign in again.
3. **Expected in SOC-Lite → Events:** only `account_registered` and `email_verified` (and a `login` event on sign-in failures). Browsing, cart, wishlist, a successful checkout and sign-out are deliberately **not** reported. That is the privacy design, not a gap.

### Step 2. Show the events arriving (SOC-Lite → Events)
Application `aporia-web` / `aporia-admin`, newest first. Point out: the account appears as `acct-<16 hex>`, a keyed pseudonym, never an email; the source address is the client address APORIA saw.

### Step 3. Trigger a controlled attack
Run the first two automated tests, which perform exactly the documented scenario (they also run detection and correlation, so Step 5's manual calls are only needed when you perform the attack by hand):

```bash
eval "$(scripts/soc-lab/aporia.sh env)"
PW_FINAL_DEMO=1 pnpm exec playwright test --project=journeys final-demo -g "1\.|2\."
```

Or reproduce any single Day 25 scenario (for example repeated failed sign-ins, `A1`) with
`PW_ATTACK_SIM=1 ATTACK_ONLY=A1 pnpm exec playwright test --project=journeys attack-simulation`.
By hand, the same behaviours are: five wrong passwords then a sixth (rate limited, 429); a signed-in customer opening `/admin` three times (404); the customer opening another customer's order URL three times (404); three checkouts with a tampered total.

### Step 4. Alerts (SOC-Lite → Alerts)
Expected three alerts for one account, **titles** in plain words:
- `3 refused administrative requests for account acct-...` (`ecommerce.admin_access_abuse`, medium)
- `3 requests for other customers' records for account acct-...` (`ecommerce.resource_access_probing`, medium)
- `3 failed checkouts for account acct-...` (`ecommerce.checkout_failure_burst`, low)

Open one: severity and the reason for it, the evidence events, the time window and the suggested next step. Click **Acknowledge**; expect "Alert acknowledged." and the status badge to change. Explain the handle: it is a keyed pseudonym (HMAC of the email). Only the APORIA operator who holds the secret can confirm whose it is, with `pnpm soc:handle <email>`; SOC-Lite cannot. (In this lab the secret is random per start and discarded, so there is nothing to look up; that is the point.)

### Step 5. Incident (SOC-Lite → Incidents)
Detection alone does not create incidents; correlation does (an admin call, or the automatic hook after scheduled detection: off in the code defaults, on in SOC-Lite's Compose file, but the lab runs detection on demand). The command in Step 3 has already called it. If you instead attacked by hand, call it yourself:

```bash
# in another terminal: sign in to the API as the lab admin and ask for correlation (admin only)
TOKEN=$(curl -s -X POST http://127.0.0.1:18094/api/v1/auth/login -H 'content-type: application/json' \
  -d "{\"username\":\"labadmin\",\"password\":\"$(cat $LAB/admin.pw)\"}" | python3 -c 'import sys,json;print(json.load(sys.stdin)["access_token"])')
curl -s -X POST http://127.0.0.1:18094/api/v1/detection/run  -H "authorization: Bearer $TOKEN" | head -c 300; echo
curl -s -X POST http://127.0.0.1:18094/api/v1/incidents/correlate -H "authorization: Bearer $TOKEN"; echo
```
(Both calls are on demand; the token and password stay in your shell and are not echoed.)

Expected: `"incidents_created": 1`. **Incidents list** shows `INC-0001`, severity medium, status open, `Activity from <address>: 3 related alert(s)`.

### Step 6. Investigate (incident detail)
Show, top to bottom: title and reference; "Grouped automatically ... review before acting" (advisory, nothing was done to anyone); **Why these alerts are grouped** (shared source address and account, how many seconds apart, which alert is the earliest, which are supporting); the **Linked alerts** table; the **Timeline**; the **Simulated response** card (playbooks are simulations, nothing outside SOC-Lite changes).

### Step 7. Lifecycle (incident detail → Manage)
In this order, checking the Timeline after each:
1. **Assignee** → `labadmin` → **Assign** ("Assignment updated.").
2. **Add a note** → type a note → **Add note** ("Note added.").
3. **Change status** → Investigating → **Update status**; then Contained → **Update status** ("contained" is a label the analyst sets; SOC-Lite contains nothing).
4. Resolved → choose a **Resolution type**, write at least 10 characters in "What happened and what was done" → **Resolve incident**.
5. Closed → a **Closure note** is required → **Close incident**. The record is now frozen for analysts.
6. As an admin: Investigating → **Reason (required)** → **Reopen**. Timeline shows "reopened (was Closed)".

If a status button stays greyed out with a spinner after several quick changes, open the incident again from the Incidents list (a known, rare UI quirk, `FINAL-PROJECT-VALIDATION-REPORT.md` section 18).

Optional: `docker compose -p aporia-demo-e2e ... restart backend` (via `scripts/soc-lab/stack.sh compose restart backend`), sign in again, and show the incident, note and timeline are intact.

### Step 8. Dashboard (SOC-Lite → Dashboard)
Open alerts `3`, open incidents `1`, alerts-by-severity (2 medium, 1 low), alerts per hour, top source IPs and users (pseudonyms). Cross-check against **Alerts** and **Incidents** lists. Point out honestly: "Time to resolve" reads *Unavailable* until an incident is resolved inside the window, and the top-bar time range is a disabled placeholder ("not available yet") on the dashboard; the **Events** page does have a working time-range filter.

### Step 9. Resilience (optional, 2 minutes)
```bash
scripts/soc-lab/stack.sh compose stop backend      # SOC-Lite goes down
#  use APORIA normally: sign-in, browse, check out: everything still works (events queue in the Postgres outbox)
scripts/soc-lab/stack.sh compose start backend     # SOC-Lite returns
curl -s -X POST http://localhost:3100/api/internal/soc/drain -H "authorization: Bearer $(cat $LAB/cron.secret)"
```
Expected: queued events arrive in SOC-Lite; sending them twice creates no duplicate alerts; alerts and the incident form afterwards exactly as if there had been no outage. (The automated version is Day 26 scenario `G2`: `pnpm test:incidents`.)

## 5. Limitations to state in the demonstration
Say them yourself before anyone asks: failed sign-ins spread over several addresses evade the per-address threshold (L1); anonymous admin scans are stopped at the proxy and not reported (V3); two accounts behind one shared address can land in one incident; account-level grouping needs an account handle; incidents have no recommendations of their own (the alerts do); coordinated attacks across many accounts are not claimed to be detected; there is no automatic blocking, by design.

## 6. Cleanup (only your own resources)

```bash
scripts/soc-lab/aporia.sh stop                     # APORIA server (by recorded pid, then by port 3100 if it is next)
scripts/soc-lab/stack.sh down                      # removes the Compose project, its volumes and network, and $LAB
docker rmi aporia-demo-backend:test                # your own image tag; leave soc-lite-frontend:local if you use it elsewhere
unset LAB PROJECT FRONTEND_PORT PW_ORIGIN SOC_E2E_URL SOC_E2E_ADMIN_USER SOC_E2E_ADMIN_FILE SOC_E2E_KEY_FILE SOC_E2E_CRON_FILE SOC_E2E_SERVER_LOG SOC_E2E_ENV_FILE SOC_E2E_DIR SOC_E2E_PROJECT
```
Do not run `docker system prune` or remove volumes by pattern: other containers on the machine are not yours to clean.
