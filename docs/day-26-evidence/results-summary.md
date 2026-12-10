# Day 26 results summary

Generated 2026-12-10T13:57:15.233Z. Correlation: POST /incidents/correlate (admin, on demand); window 1 h, lookback 24 h. Detection: POST /detection/run (on demand).

Verdicts: 15 PASSED, 3 PARTIALLY VALIDATED. 183 checks, 0 failed. 6 items not covered (below).

| ID | Group | Scenario | Verdict | Checks | Incident(s) | Alerts | Timings |
|---|---|---|---|---|---|---|---|
| B | Correlation | Mixed e-commerce attack: refused admin access, order probing and checkout abuse by one account become one incident | PASSED | 12/12 | INC-0001 | 3 | delivery 2.0 s; attack_end_to_delivered 2.0 s; correlate 27 ms |
| C | Correlation | Unrelated accounts: the same attack by two accounts on different addresses stays two incidents | PASSED | 5/5 | INC-0002, INC-0003 | 0 |  |
| D | Correlation | Shared source address: two accounts behind one address | PARTIALLY VALIDATED | 4/4 | 6b1aaee30ed1bd72b784e768 | 5 |  |
| E | Correlation | One account used from two addresses: grouped by the account, with both addresses shown | PARTIALLY VALIDATED | 5/5 | INC-0005 | 2 |  |
| A | Correlation | Related authentication alerts: guessing, then a correct sign-in, become one incident (a weak alert alone never does) | PASSED | 9/9 | INC-0006 | 2 |  |
| F | Correlation | Duplicate delivery: re-sent events do not inflate alerts or create incidents | PASSED | 5/5 | 6b1aaead0ed1bd72b784e70e | 0 |  |
| G1 | Correlation | Delayed and out-of-order events (labelled synthetic): same incident as in-order delivery | PASSED | 8/8 | INC-0007 | 2 |  |
| G2 | Correlation | SOC-Lite outage: customers keep working, queued events arrive late and form the same incident | PASSED | 5/5 | INC-0009 | 3 | outage_ms 28.9 s; recovery_delivery 446 ms |
| H1 | Correlation | Independent incidents: the same account attacking again hours later is a separate incident | PASSED | 3/3 | 6b1aafa9d4bbc7bca4fac71f, 6b1aafa9d4bbc7bca4fac70d | 0 |  |
| H2 | Correlation | Continuation: a related alert shortly after resolution reopens the incident | PASSED | 4/4 | INC-0012 | 0 |  |
| L | Alert lifecycle | Alert creation, evidence, state changes, history and persistence | PASSED | 21/21 |  | 1 |  |
| R1 | Security | Incident authorization: viewers read, analysts manage, only admins correlate; nobody without a session does anything | PASSED | 13/13 | 6b1aafaf5d166bfd6b3f537e | 0 |  |
| R2 | Security | Invalid identifiers, malformed bodies and duplicate or concurrent operations | PASSED | 19/19 |  | 0 |  |
| R3 | Security | Malformed evidence is rejected at ingestion and never becomes an alert | PASSED | 7/7 |  | 0 |  |
| W | Analyst workflow | Complete investigation of the mixed attack: open, assign, investigate, note, contain, resolve, close, reopen; with the analyst UI | PARTIALLY VALIDATED | 30/30 | INC-0001 | 0 |  |
| DB | Dashboard | Dashboard totals, severities, series and incident counts agree with the stored alerts, incidents and events | PASSED | 21/21 | 6b1aafb8e9d8745825b6185b | 0 |  |
| UI | Analyst UI | Long histories, a phone-sized screen and empty states stay usable | PASSED | 6/6 | INC-0015 | 0 |  |
| PV | Security | Nothing sensitive in any alert, incident, timeline or event the suite produced | PASSED | 6/6 |  | 0 |  |

## Limitations recorded by scenarios

- **D** (PARTIALLY VALIDATED): Incidents are linked by a shared source address OR a shared account, so two unrelated accounts behind one address (an office or carrier NAT) are grouped into one incident. The alerts stay per account and the reason names the address, but the incident itself is not account-scoped.
- **E** (PARTIALLY VALIDATED): Account-level grouping works only for alerts that carry the account handle. Alerts keyed on an address alone (access.repeated_denied, ecommerce.auth_rate_limit_abuse, per-address sign-in rules) join the account's incident only through a shared address.
- **W** (PARTIALLY VALIDATED): The incident detail has no recommended-steps text of its own; the advice lives in each alert's description.

## Not supported / not tested

- **X1 Recommended investigation steps on the incident itself** (NOT SUPPORTED): Advice exists on every alert; the incident page has none of its own (scenario W).
- **X2 Account-scoped incidents behind a shared address (NAT)** (NOT SUPPORTED): Incidents link by shared source address OR shared account, so unrelated accounts behind one address can share an incident (scenario D).
- **X3 Cross-account and distributed-attack correlation** (NOT SUPPORTED): Nothing groups different accounts on different addresses; not claimed.
- **X4 Automatic correlation after each scheduled detection run** (NOT TESTED): Off by default (an operator setting). This suite uses the on-demand admin call; SOC-Lite's own integration tests cover the automatic hook.
- **X5 Alert-level concurrent updates** (NOT TESTED): Covered by SOC-Lite's own race tests; this suite exercises concurrency on incidents only.
- **X6 Correlation of alerts more than 24 hours apart** (NOT TESTED): Outside the correlation lookback by design.

## Checks

### B Mixed e-commerce attack: refused admin access, order probing and checkout abuse by one account become one incident

- passed: three alerts for the account, named after the three behaviours (ecommerce.admin_access_abuse, ecommerce.checkout_failure_burst, ecommerce.resource_access_probing)
- passed: no incident exists before correlation runs (it is on demand)
- passed: correlation created an incident ({"alerts_considered":3,"alerts_truncated":false,"incidents_created":1,"alerts_attached":0,"incidents_reopened":0,"conflicts":0,"errors":0,"left_ungrouped":0})
- passed: exactly one incident for the account (1)
- passed: incident holds all 3 alerts, automatic, new (3 auto open)
- passed: incident severity is the highest alert severity (medium) (medium)
- passed: incident names the account and the address
- passed: every alert has a recorded reason (seed,related,supporting)
- passed: reasons name the shared account and address
- passed: the low checkout alert joined as supporting evidence (seed,related,supporting)
- passed: running correlation again changes nothing ({"alerts_considered":0,"alerts_truncated":false,"incidents_created":0,"alerts_attached":0,"incidents_reopened":0,"conflicts":0,"errors":0,"left_ungrouped":0})
- passed: no sensitive data in the incident

### C Unrelated accounts: the same attack by two accounts on different addresses stays two incidents

- passed: two different account handles
- passed: each account has exactly one incident (1/1)
- passed: the two incidents are different
- passed: neither incident mentions the other account or address
- passed: each holds its own three alerts

### D Shared source address: two accounts behind one address

- passed: two account handles behind the one address
- passed: e-commerce alerts stay per account: four alerts, none mixes the two accounts (1,1,1,1)
- passed: the only alert that names both accounts is the address-keyed one (access.repeated_denied) (access.repeated_denied)
- passed: the grouping reason is shown and is the shared address, not an account

> actual: 1 incident(s) for the address; one incident holds both accounts; reason signals: source_ip, account

### E One account used from two addresses: grouped by the account, with both addresses shown

- passed: the same account handle on both addresses
- passed: two alerts, one per behaviour, on different addresses (ecommerce.resource_access_probing:10.149.250.155 ecommerce.admin_access_abuse:10.184.116.182)
- passed: one incident groups them through the account (1)
- passed: the incident lists both addresses
- passed: the reason is the shared account

### A Related authentication alerts: guessing, then a correct sign-in, become one incident (a weak alert alone never does)

- passed: 5 wrong passwords rejected (401,401,401,401,401)
- passed: the failed-login alert exists but is only low and weak (auth.repeated_failed_login:low)
- passed: a weak low alert alone does not create an incident
- passed: 5 more wrong passwords rejected
- passed: the correct password is then accepted
- passed: failed-login alert escalated to medium and success-after-failures is high (auth.success_after_failures:high:11,auth.repeated_failed_login:medium:10)
- passed: one incident groups both authentication alerts (1)
- passed: the high alert seeded it and the weak alert is supporting (supporting,seed)
- passed: the failed-login alert is the same record that grew from 5 to 10 events (not a second alert)

### F Duplicate delivery: re-sent events do not inflate alerts or create incidents

- passed: all 12 re-sent events were answered as duplicates (+12 of 12)
- passed: no event stored twice
- passed: alert ids and counts unchanged after repeated detection runs
- passed: correlation after the duplicates creates and attaches nothing ({"alerts_considered":0,"alerts_truncated":false,"incidents_created":0,"alerts_attached":0,"incidents_reopened":0,"conflicts":0,"errors":0,"left_ungrouped":0})
- passed: the incident is unchanged

### G1 Delayed and out-of-order events (labelled synthetic): same incident as in-order delivery

- passed: first, partial delivery accepted ({"accepted":4,"duplicates":0,"rejected":0,"failed":0,"errors":[],"errors_truncated":false})
- passed: after the partial delivery there is no incident yet (one medium alert alone is not enough)
- passed: the older, late events are accepted ({"accepted":2,"duplicates":0,"rejected":0,"failed":0,"errors":[],"errors_truncated":false})
- passed: reference actor delivered in order
- passed: both actors have one incident
- passed: late delivery produced the same alerts as in-order delivery (ecommerce.admin_access_abuse:3,ecommerce.resource_access_probing:3)
- passed: and the same incident shape (2/2)
- passed: incident times follow the events, not the delivery (2026-12-10T13:04:14.982000Z)

### G2 SOC-Lite outage: customers keep working, queued events arrive late and form the same incident

- passed: SOC-Lite is really down
- passed: a normal customer registered and completed a purchase during the outage
- passed: the attacker's security events were queued, not lost (12 pending)
- passed: the same three alerts and one incident form after recovery (3/1)
- passed: incident timing follows the attack, not the late delivery

### H1 Independent incidents: the same account attacking again hours later is a separate incident

- passed: first attack formed one incident (1)
- passed: the second attack, 2 h later, is its own incident (gap beyond the 1 h window) (2,2)
- passed: the first incident was not modified

### H2 Continuation: a related alert shortly after resolution reopens the incident

- passed: an analyst resolved it (200)
- passed: the resolved incident was reopened, not duplicated ({"alerts_considered":2,"alerts_truncated":false,"incidents_created":0,"alerts_attached":2,"incidents_reopened":1,"conflicts":0,"errors":0,"left_ungrouped":0})
- passed: it now holds the new alerts too and is active again (4 investigating)
- passed: the timeline records the reopening

### L Alert creation, evidence, state changes, history and persistence

- passed: detection created one alert for the rule, severity and account ({"r":"ecommerce.checkout_failure_burst","s":"low","c":3})
- passed: evidence points at the 3 matching events, each readable (200,200,200)
- passed: repeated detection runs leave one alert with the same count
- passed: a new alert starts as new and unassigned (new)
- passed: a viewer cannot acknowledge (403)
- passed: nobody can without signing in (401)
- passed: an analyst acknowledges it
- passed: acknowledging twice is refused (409), not repeated
- passed: assignment to an analyst works
- passed: moves to in progress
- passed: closing without a resolution is refused (422)
- passed: a note is recorded
- passed: resolved with a reason
- passed: resolved cannot jump back to acknowledged (409)
- passed: reopening needs a reason (422)
- passed: reopened with a reason, back in progress
- passed: a detection run does not undo the analyst's state
- passed: history lists each step in order with the acting analyst (reopened,status_changed,note,status_changed,assigned,acknowledged)
- passed: state and history survive a backend restart ({"s":"in_progress","n":6} / {"s":"in_progress","n":6})
- passed: alert, evidence and count survive too
- passed: the audit log recorded the analyst's actions on the alert (6)

### R1 Incident authorization: viewers read, analysts manage, only admins correlate; nobody without a session does anything

- passed: an analyst creates a manual incident from an alert (201)
- passed: viewer cannot create (403) and a stranger gets 401 (403/401)
- passed: viewer cannot edit (403) and a stranger gets 401 (403/401)
- passed: viewer cannot assign (403) and a stranger gets 401 (403/401)
- passed: viewer cannot status (403) and a stranger gets 401 (403/401)
- passed: viewer cannot note (403) and a stranger gets 401 (403/401)
- passed: viewer cannot link (403) and a stranger gets 401 (403/401)
- passed: viewer cannot unlink (403) and a stranger gets 401 (403/401)
- passed: an analyst cannot run correlation (admin only, 403)
- passed: a viewer can read the incident list and detail
- passed: nobody can read incidents without a session (401)
- passed: none of the refused attempts changed the incident
- passed: the audit log recorded the creation

### R2 Invalid identifiers, malformed bodies and duplicate or concurrent operations

- passed: GET /incidents/not-an-id is 404 or 422, never 500 (404)
- passed: GET /incidents/123 is 404 or 422, never 500 (404)
- passed: GET /incidents/000000000000000000000000 is 404 or 422, never 500 (404)
- passed: GET /incidents/000000000000000000000000/timeline is 404 or 422, never 500 (404)
- passed: changing the status of a missing incident is 404
- passed: linking a missing alert is refused
- passed: a malformed alert id is 422
- passed: duplicate alert ids in one request are 422
- passed: an unknown field is rejected (422)
- passed: a too-short title is rejected (422)
- passed: resolving without details is rejected (422)
- passed: linking an alert already in this incident is refused (409)
- passed: an unknown assignee is refused
- passed: resolving twice: first succeeds, second is refused (409) (200/409)
- passed: the timeline shows one resolution (status_changed,created)
- passed: reopened for the concurrency test
- passed: two simultaneous resolves: exactly one wins, the other is refused (409) (409/200)
- passed: simultaneous edits never produce a server error (409/200)
- passed: final state is consistent: one title, resolved once (Edited by analyst two / resolved)

### R3 Malformed evidence is rejected at ingestion and never becomes an alert

- passed: malformed event (10 fields) is not accepted (422 {"accepted":0,"duplicates":0,"rejected":1,"failed":0,"errors":[{"index":0,"error)
- passed: malformed event (10 fields) is not accepted (422 {"accepted":0,"duplicates":0,"rejected":1,"failed":0,"errors":[{"index":0,"error)
- passed: malformed event (11 fields) is not accepted (422 {"accepted":0,"duplicates":0,"rejected":1,"failed":0,"errors":[{"index":0,"error)
- passed: malformed event (10 fields) is not accepted (422 {"accepted":0,"duplicates":0,"rejected":1,"failed":0,"errors":[{"index":0,"error)
- passed: a bad event beside a good one does not block the good one ({"accepted":1,"duplicates":0,"rejected":1,"failed":0,"errors":[{"index":1,"errors":[{"loc":["source_ip"],"msg":"Value er)
- passed: only the good event is stored
- passed: no ingest without a key (401/403)

### W Complete investigation of the mixed attack: open, assign, investigate, note, contain, resolve, close, reopen; with the analyst UI

- passed: 1. the incident appeared after correlation, open and unassigned
- passed: 2-3. the affected account and address are identifiable
- passed: 4. the three alerts are listed with rule, severity and status (ecommerce.admin_access_abuse:medium,ecommerce.resource_access_probing:medium,ecommerce.checkout_failure_burst:low)
- passed: 5. every evidence event referenced by the alerts is readable and is this account's activity (9 refs)
- passed: 6. the incident says why it was created (signals and time gap per alert)
- passed: recommended investigation steps are given on each alert (onsider reviewing or resetting its credentials. Nothing is locked automatically. | (es). Review the account and the addresses used; the records were not disclosed. | adata.reason), and check whether the same address is failing for other accounts.)
- passed: 7. assignment works and is recorded
- passed: 8. open -> investigating
- passed: 9. an investigation note is recorded
- passed: UI: reference, status and severity are visible
- passed: UI: the account handle and address are shown
- passed: UI: names the detection "Repeated refused administrative access"
- passed: UI: names the detection "Repeated access to other customers' records"
- passed: UI: names the detection "Repeated checkout failures"
- passed: UI: each alert shows why it joined (shared address and account, time apart)
- passed: UI: states that grouping is advisory and nothing was done automatically
- passed: UI: the analyst's note and assignee are visible
- passed: UI: nothing sensitive on the page
- passed: closing straight from investigating is refused (409)
- passed: investigating -> contained (an analyst's label; SOC-Lite contains nothing)
- passed: 10. resolved with structured details; resolved time recorded
- passed: closing needs a note (422)
- passed: resolved -> closed with a note; closed time recorded
- passed: a closed incident is immutable for analysts (edit, note, link refused)
- passed: an analyst cannot reopen a closed incident (403)
- passed: an admin must give a reason to reopen (422) (422)
- passed: an admin reopens it with a reason; resolution and closure cleared
- passed: 11. state persists across a backend restart
- passed: 12. the timeline holds the whole story in order (created,assigned,status_changed,note,status_changed,status_changed,status_changed,reopened)
- passed: 12. the audit log has the lifecycle, including the refused reopen (incident.reopen:success,authz.denied:denied,incident.close:success,incident.resolve:success,incident.status_change:success,incident.note_add:success,incident.status_change:success,incident.assign:success,incident.auto_create:success)

### DB Dashboard totals, severities, series and incident counts agree with the stored alerts, incidents and events

- passed: open alerts = stored alerts that are new, acknowledged or in progress (34 vs 34)
- passed: open incidents = stored incidents that are open, investigating or contained (resolved and closed excluded) (12 vs 12)
- passed: alerts created in the window with severity critical (0 vs 0)
- passed: alerts created in the window with severity high (1 vs 1)
- passed: alerts created in the window with severity medium (27 vs 27)
- passed: alerts created in the window with severity low (6 vs 6)
- passed: alerts created in the window with severity info (0 vs 0)
- passed: critical alerts KPI matches the critical count
- passed: events total = events stored with a timestamp in the window (138 vs 138)
- passed: mean time to resolve matches the resolved incidents (or is unavailable when there are none) (0 vs 0.005 (n=1))
- passed: events series: 24 ordered hourly points, and its total equals the stored events (138 vs 138)
- passed: alerts series: per-severity totals equal the stored alerts in the same hours (0,1,27,6,0 vs 0,1,27,6,0)
- passed: the top account's count equals its stored events in the window (13 vs 13)
- passed: alert filter severity=medium returns exactly the medium alerts
- passed: incident filter status=open returns exactly the open incidents
- passed: incident filter origin=manual returns exactly the manual incidents
- passed: three refreshes with no new data are identical
- passed: a new low alert adds 1 open alert, 1 low alert and 3 events (1/1/3)
- passed: resolving it removes it from open alerts but not from the window's severity counts
- passed: two medium alerts and their incident add 2 open alerts, 2 medium and 1 open incident (2/2/1)
- passed: resolving the incident removes it from open incidents and adds one to the resolved sample (12 / n=2)

### UI Long histories, a phone-sized screen and empty states stay usable

- passed: 60 notes plus history are stored (61)
- passed: phone: the incident list does not scroll sideways (0)
- passed: phone: the incident detail does not scroll sideways (0)
- passed: a 60-note history renders (newest first), and either shows all or offers more (50 shown, 1 'more' controls)
- passed: the newest note is the first one shown
- passed: an empty filter result says so instead of showing a blank table

> long history: 50 of 60 notes rendered at once, with a control for the rest

### PV Nothing sensitive in any alert, incident, timeline or event the suite produced

- passed: alerts carry no emails, passwords, tokens or keys (38 alerts; )
- passed: incident summaries carry none (15 incidents)
- passed: incident details and timelines carry none (0/0)
- passed: stored events carry none (150 events)
- passed: every account in an alert or incident is a pseudonym, never an address
- passed: synthetic and test activity is identifiable

> The lab's own analyst accounts use example.com addresses; those appear only in the user directory, never in alert, incident or event data.

