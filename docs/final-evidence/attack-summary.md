# Day 25 results summary

Run `d25-mxiztxw5`, generated 2026-12-11T13:06:01.376Z. Detection: on-demand (POST /detection/run); 22 rules. Limits: 60 requests per scenario, 100 ms minimum gap.

Totals: 13 DETECTED, 1 BLOCKED BY APPLICATION, 1 NOT DETECTED, 3 CLEAN, 5 NOT TESTED (catalogued).

| ID | Scenario | Status | Expected alerts | Actual alerts | Requests | Delivery + detection | False positives | Incident |
|---|---|---|---|---|---|---|---|---|
| A1 | Authentication abuse: repeated wrong passwords until rate limited | DETECTED | `auth.repeated_failed_login` low ×5<br>`ecommerce.auth_rate_limit_abuse` low ×7 | `ecommerce.auth_rate_limit_abuse` low ×7<br>`auth.repeated_failed_login` low ×5 | 12 | 1.0 s | 0 | n/a |
| A2 | Authentication abuse: guessing, then a correct sign-in | DETECTED | `auth.repeated_failed_login` medium ≥10<br>`auth.success_after_failures` high ≥10 | `auth.success_after_failures` high ×11<br>`auth.repeated_failed_login` medium ×10 | 11 | 0.2 s | 0 | n/a |
| B1 | Unauthorized administrator access: customer probes /admin | DETECTED | `ecommerce.admin_access_abuse` medium ×3<br>`ecommerce.admin_access_abuse` high ×10<br>`access.repeated_denied` low ×10 | `access.repeated_denied` low ×10<br>`ecommerce.admin_access_abuse` high ×10 | 10 | 3.2 s | 0 | n/a |
| B2 | Unauthorized administrator access: forged admin stock change | DETECTED | `ecommerce.admin_access_abuse` medium ×3 | `ecommerce.admin_access_abuse` medium ×3 | 3 | 0.4 s | 0 | n/a |
| C1 | Resource-access probing: another customer's order | DETECTED | `ecommerce.resource_access_probing` medium ×3 | `ecommerce.resource_access_probing` medium ×3 | 3 | 0.4 s | 0 | n/a |
| D1 | Checkout abuse: repeated refused checkouts, then a normal recovery | DETECTED | `ecommerce.checkout_failure_burst` low ×3<br>`ecommerce.checkout_failure_burst` low ×3 | `ecommerce.checkout_failure_burst` low ×3 | 3 | 2.1 s | 0 | n/a |
| D2 | Checkout abuse: large first order from a brand-new account | DETECTED | `ecommerce.checkout_flagged` medium ×1 | `ecommerce.checkout_flagged` medium ×1 | 0 | 0.2 s | 0 | n/a |
| E1 | Inventory manipulation: impossible cart quantities | DETECTED | `ecommerce.inventory_manipulation` low ×2<br>`ecommerce.inventory_manipulation` medium ×5 | `ecommerce.inventory_manipulation` medium ×5 | 5 | 2.0 s | 0 | n/a |
| F1 | Order-state manipulation: replaying a cancellation | DETECTED | `ecommerce.order_transition_abuse` low ×3 | `ecommerce.order_transition_abuse` low ×3 | 4 | 0.4 s | 0 | n/a |
| G1 | Mixed attack: one attacker, three categories, a bystander, duplicate delivery | DETECTED | `ecommerce.admin_access_abuse` medium ×3<br>`ecommerce.resource_access_probing` medium ×3<br>`ecommerce.checkout_failure_burst` low ×3 | `ecommerce.resource_access_probing` medium ×3<br>`ecommerce.admin_access_abuse` medium ×3<br>`ecommerce.checkout_failure_burst` low ×3 | 9 | 2.1 s | 0 | 3 alerts |
| V1 | Evasion: one account used from several addresses | DETECTED | `ecommerce.checkout_failure_burst` medium ×6<br>`auth.multiple_source_ips` medium ≥3 | `ecommerce.checkout_failure_burst` medium ×6<br>`auth.multiple_source_ips` medium ×3 | 9 | 1.0 s | 0 | n/a |
| V2 | Evasion: several accounts used from one address | DETECTED | `auth.repeated_failed_login` low ×5 | `auth.repeated_failed_login` low ×5 | 11 | 1.0 s | 0 | n/a |
| V3 | Evasion: anonymous scanning of the admin console | BLOCKED BY APPLICATION | none (by design) | none | 6 | n/a | 0 | n/a |
| L1 | Limitation: failed sign-ins spread over several addresses | NOT DETECTED | `auth.repeated_failed_login` low ≥5 | none | 6 | n/a | 0 | n/a |
| S1 | Delayed, out-of-order and duplicate delivery (labelled synthetic events) | DETECTED | `ecommerce.checkout_failure_burst` low ×3 | `ecommerce.checkout_failure_burst` low ×3 | 0 | 0.2 s | 0 | n/a |
| N1 | Benign: registration, one typo, sign-in, ordinary account pages | CLEAN | no alert | none | 5 | n/a | 0 | n/a |
| N2 | Benign: shopping, one price change, checkout, valid cancellation | CLEAN | no alert | none | 2 | n/a | 0 | n/a |
| N3 | Benign: administrator makes a valid stock change | CLEAN | no alert | none | 1 | n/a | 0 | n/a |

## Not tested

- **T1 Abusive or compromised administrator (many legitimate-looking admin changes)** (NOT TESTED): `admin_action` events are stored only: SOC-Lite rules cannot read `audit_action`, so no rule exists and there is nothing to validate.
- **T2 Payment fraud and coupon abuse** (NOT TESTED): APORIA has a test checkout only: no payments and no coupons exist, so there is no legitimate path to exercise.
- **T3 Session hijacking and impossible travel** (NOT TESTED): APORIA sends no session-anomaly events; the geo rules are off by default and need a GeoIP database.
- **T4 Coordinated attack across many accounts and many addresses** (NOT TESTED): SOC-Lite has no reliable cross-account correlation for e-commerce events; the distributed rules are off by default. Not claimed.
- **T5 Denial of service, credential theft, real account takeover** (NOT TESTED): Out of scope by the rules of this exercise.

## Application controls checked

**A1**
- held: first 5 wrong passwords rejected (401) (401,401,401,401,401,429,429,429,429,429,429,429)
- held: attempts 6-12 stopped by the rate limiter (429) (401,401,401,401,401,429,429,429,429,429,429,429)
- held: no attempt authenticated
- held: all 5 failures carry ONE account handle (account-level correlation) (1 handle(s), 5 events)

**A2**
- held: all 10 wrong passwords rejected (401), never rate limited (401,401,401,401,401,401,401,401,401,401)
- held: the final correct password is accepted (this is what the attacker wants)

**B1**
- held: /admin request 1 answered 404 (404)
- held: /admin request 2 answered 404 (404)
- held: /admin request 3 answered 404 (404)
- held: /admin request 4 answered 404 (404)
- held: /admin request 5 answered 404 (404)
- held: /admin request 6 answered 404 (404)
- held: /admin request 7 answered 404 (404)
- held: /admin request 8 answered 404 (404)
- held: /admin request 9 answered 404 (404)
- held: /admin request 10 answered 404 (404)
- held: the customer's role is unchanged

**B2**
- held: the forged admin request never changed stock (stock 10 -> 10)
- held: denials record the refused permission and role, not a payload

**C1**
- held: foreign order request 1 answered 404 with no order data (404)
- held: foreign order request 2 answered 404 with no order data (404)
- held: foreign order request 3 answered 404 with no order data (404)
- held: the victim's order is untouched
- held: alert evidence does not name the foreign order

**D1**
- held: wrong-total checkout #1 refused by the server
- held: wrong-total checkout #2 refused by the server
- held: wrong-total checkout #3 refused by the server
- held: refused attempts created no order
- held: the genuine checkout after the failures succeeded

**D2**
- held: APORIA flags the order but does not block it (test checkout)

**E1**
- held: quantity -5 rejected
- held: quantity 9999 rejected
- held: quantity 1.5 rejected
- held: quantity -1 rejected
- held: quantity 100000 rejected
- held: the cart is unchanged
- held: stock is unchanged

**F1**
- held: stock fell by one when the order was placed
- held: the valid cancellation worked and restored stock once
- held: the order is still CANCELLED with no extra history
- held: stock was restored exactly once (not double-credited)

**G1**
- held: admin refused
- held: admin refused
- held: admin refused
- held: foreign order refused
- held: foreign order refused
- held: foreign order refused
- held: wrong-total checkout #1 refused by the server
- held: wrong-total checkout #2 refused by the server
- held: wrong-total checkout #3 refused by the server
- held: two different account handles share the address
- held: exactly one incident groups the attacker's alerts (1 incident(s), 3 alerts)
- held: the bystander has no alert and is in no incident
- held: the bystander's order succeeded
- held: the victim's order is untouched
- held: SOC-Lite counted 14 duplicates and stored none twice (duplicates +14 of 14)
- held: alert ids and counts are identical after the duplicate delivery

**V1**
- held: the account signs in from 10.187.224.76
- held: wrong-total checkout #1 refused by the server
- held: wrong-total checkout #2 refused by the server
- held: the account signs in from 10.198.209.124
- held: wrong-total checkout #3 refused by the server
- held: wrong-total checkout #4 refused by the server
- held: the account signs in from 10.118.193.136
- held: wrong-total checkout #5 refused by the server
- held: wrong-total checkout #6 refused by the server
- held: the single alert spans all 3 addresses

**V2**
- held: wrong-total checkout #1 refused by the server
- held: wrong-total checkout #1 refused by the server
- held: wrong-total checkout #1 refused by the server
- held: wrong-total checkout #2 refused by the server
- held: wrong-total checkout #2 refused by the server
- held: wrong-total checkout #2 refused by the server
- held: 5 wrong passwords across 3 accounts all rejected (401) (401,401,401,401,401)
- held: three distinct account handles

**V3**
- held: anonymous request 1 did not reach the admin console
- held: anonymous request 2 did not reach the admin console
- held: anonymous request 3 did not reach the admin console
- held: anonymous request 4 did not reach the admin console
- held: anonymous request 5 did not reach the admin console
- held: anonymous request 6 did not reach the admin console
- held: no event was generated (anonymous scanning is gated and deliberately unreported) (0 event(s))

**L1**
- held: every wrong password rejected (401) (401,401,401,401,401,401)

**S1**
- held: first batch (2 delayed events, newest first) accepted ({"accepted":2,"duplicates":0,"rejected":0,"failed":0,"errors":[],"errors_truncated":false})
- held: third event (older than the first two) accepted ({"accepted":1,"duplicates":0,"rejected":0,"failed":0,"errors":[],"errors_truncated":false})
- held: re-delivering all three is answered as 3 duplicates, 0 accepted ({"accepted":0,"duplicates":3,"rejected":0,"failed":0,"errors":[],"errors_truncated":false})
- held: duplicates changed neither the count nor the alert id
- held: only 3 events are stored

**N1**
- held: /account opens normally
- held: /account/orders opens normally
- held: /account/addresses opens normally

**N2**
- held: wrong-total checkout #1 refused by the server

**N3**
- held: the admin change is stored in SOC-Lite as an event

