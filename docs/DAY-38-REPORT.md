# Day 38 report: secrets, account disable, CI and dependency hygiene, Neon

Date: 2026-12-19. Branch `feat/day-37-production-readiness-audit`. Day 37's documents are `c3ff8c8`; the Day 38 commits
are listed in section 11. **Nothing is pushed, merged or deployed.** Sections 1 to 10 record the first pass (before the
follow-up authorization); **section 11 records the finalization and supersedes any "pending" or "uncommitted" statement
above**: the work is committed, Dependabot is enabled, the Neon `dev` branch is extended and the migration is applied to
`dev` only. `production` was never contacted or changed.

**Verdict (first pass): Day 38 closed the items it was scoped to, and the application is still not ready to deploy.** What remains is
listed in section 8. Local checks passing is not deployment readiness.

## 1. Phase 1: Day 37 documentation

Committed only `docs/DAY-37-PRODUCTION-READINESS-REPORT.md` and `docs/PHASE-7-CONTEXT.md` as `c3ff8c8`. The Day 37 report
is preserved unchanged; corrections to it are in section 9 of this report.

## 2. Phase 2: secret and Git history audit

| Check | Result |
|---|---|
| Gitleaks 8.30.1 over **all refs** (69 commits, 0 tags), values redacted | 4 candidates, all in tracked test files |
| Gitleaks over the working tree | 1,685 candidates: 4 are the same fixtures; **1,681 are in git-ignored local files** (`.data/outbox` development emails, `.next` build output) that were never committed |
| Sensitive file names on any ref (`.env*`, `.neon`, `.mcp.json`, `.data/`, keys, certificates) | none (only `.env.example`) |
| `git ls-files` for the same names | none |
| Rewrites needed | none; history was not touched; no tag was touched |

The four candidates were reviewed in context with values masked and are **test fixtures, not secrets**:
`tests/helpers/soc-mock.ts` and `playwright.config.ts` hold a fake key for the local mock SOC-Lite receiver;
`tests/db/security-events.spec.ts` feeds hostile fake values (`hunter2`, `Bearer abc.def.ghi`, a card number, a truncated
JWT-shaped string) to the redaction test to prove they are scrubbed.

**Conclusion: no genuine exposure was found in tracked files or in history, so no credential rotation is required on
this evidence.** Limits of that conclusion: Gitleaks finds what is shaped like a secret in what was committed; it cannot
see secrets that were never committed, and `.env.local` / `.neon` were deliberately not opened. The `.data/outbox` files
contain development verification links and are git-ignored; they stay local.

Changes:
- `.gitignore`: `.mcp.json` added (it can embed tokens; Day 37 F6).
- `.gitleaks.toml`: default rules stay on; two narrow `[[allowlists]]` entries silence only those fixtures by file and
  rule. With it, the history scan reports **0 findings**. No broad path allowlist exists, so a new finding must be reviewed.
- `.github/workflows/ci.yml`: new `secrets` job (full history, pinned `gitleaks:v8.30.1` container, `--redact`).
- Repository facts that raise the stakes: **the repository is public**, so anything committed is published.
  GitHub's own secret scanning and push protection are already enabled.

## 3. Phase 3: account disable

### Design (and what was investigated first)
APORIA had no account status at all (Day 37 F5): the `User` model had a role and nothing else, and the only response to a
bad account was a CLI role change. Better Auth was extended rather than replaced, and its optional admin/ban plugin was
deliberately **not** added, to avoid a second set of administrative endpoints.

| Requirement | Implementation |
|---|---|
| Server-side status | `users.status` (`ACTIVE`/`DISABLED`), `disabledAt`, `disabledReason`; migration `20261219000000_user_status` with a CHECK on the status and a CHECK that the markers agree with it; `input: false` so a client can never set it |
| Enforced at login | Better Auth `databaseHooks.session.create.before` refuses any session for a non-`ACTIVE` owner (HTTP 403, code `ACCOUNT_DISABLED`). It runs only after the password verified, so it reveals nothing to someone without valid credentials; wrong passwords and unknown emails still get the one generic message |
| Enforced on authenticated requests | `getCurrentUser()` returns "signed out" for any status other than `ACTIVE` (fail closed) on every page, layout, Server Action and Route Handler, and removes any session row it finds for a disabled account |
| Session refresh | Better Auth refreshes by extending an existing row; disabled accounts have no rows, and cannot obtain one |
| Revocation | All of the account's sessions are deleted **in the same transaction** that sets the status: immediate, not bounded |
| Admin only | new permission `user:disable`, held by ADMIN only (STAFF and CUSTOMER never have it); one Server Action, `setAccountStatus`, authorizes it before anything else |
| Audit | `user.disable` / `user.enable` in `audit_logs` in the same transaction (actor, target, role, from/to, optional note of at most 200 characters) plus an `admin_action` security event; a refused attempt leaves no audit entry; a disabled-account sign-in is reported as `login_failed` with reason `account_disabled` |
| Last administrator | the last *active* administrator cannot be disabled, and nobody can disable themselves. One ordered `SELECT ... FOR UPDATE` locks every active administrator and the target, so two concurrent changes serialize. `pnpm admin:promote` now counts **active** administrators when refusing to demote the last one |
| Existing behaviour | roles, permissions, sign-in messages for ordinary failures, rate limits and the SOC-Lite event catalogue are unchanged; all earlier suites still pass |
| Not implemented (as instructed) | account deletion, self-service closure, a user-visible reason, bulk or automatic disabling |

UI: the **Customers** page (ADMIN only) gained *Status* and *Access* columns, a *Disable* confirmation dialog with an
optional note, and *Re-enable*. There is no button for one's own account. The sign-in forms show "This account has been
disabled" only for the refused-after-password case. The 1280 px page and the dialog were reviewed visually; at 390 px only the layout was measured (no page-level horizontal overflow), not reviewed by eye.

### Tests (all new, none weakened)
- `tests/journeys/account-disable.spec.ts` (5 tests, real browser, real Server Actions):
  a customer is signed out at once, a copied cookie authenticates nothing (probed from a separate context), a
  replayed profile-save by the disabled account changes nothing, the right password is refused with no session created,
  wrong password and unknown email stay generic, the audit trail is exact, and re-enabling restores sign-in only;
  a staff member loses `/admin`; an administrator disabled by another administrator loses every permission and can be
  restored; customers, staff and anonymous callers replaying a genuine captured disable request change nothing while an
  administrator can; a status set directly in the database is refused on the next request and the leftover session removed.
- `tests/db/account-status.spec.ts` (10 tests): session deletion scoped to the target, audit contents, idempotence,
  note trimming and cap, self-disable, last administrator (including that a disabled administrator does not count and
  that customers and staff do not depend on the administrator count), **two administrators disabling each other
  concurrently leave exactly one active (5 rounds)**, and the database constraints. Rolled-back transactions and an
  advisory lock keep these tests from touching any real administrator.
- **Mutation checks:** removing `FOR UPDATE` makes the concurrency test fail on round 0 every time; removing the
  `getCurrentUser` status check fails the direct-database test; removing the session-create hook fails three journeys.
- **Migration over existing data:** the six earlier migrations were applied, two accounts inserted, then the new
  migration: both accounts became `ACTIVE`, no markers, nothing lost.
- Two defects in the **tests** were found and fixed along the way: an invalid-cookie probe through the administrator's own
  request context cleared the administrator's cookie in the shared jar (the server answers an invalid cookie by clearing
  it), and a database test set `ACTIVE` without clearing the markers (the new constraint correctly refused it).

### Pre-existing test bug fixed
`tests/db/catalogue.db.spec.ts` restored `process.env.NEON_BRANCH = saved` after a guard test; when `saved` was
`undefined`, Node stores the **string** `"undefined"`, after which the guard refused every other database test in that
worker. It appears only when no `NEON_BRANCH` is set (as in CI) and depends on which worker runs which test, so it
passed on Day 37 by scheduling luck and was masked in CI by retries. Fixed by deleting the variable when it was unset
(`catalogue.db.spec.ts`, guard test); not a weakened assertion.

### Limits (also in `SECURITY.md`)
- A sign-in that read the old status a few milliseconds before the disable commits could still insert one session
  afterwards. APORIA's pages and actions refuse and remove it on the next request; Better Auth's own `/api/auth/*`
  endpoints would still answer for that one session until then.
- The `promote` CLI's last-administrator check is a count, not a locked transaction (single operator, as before).
- If every administrator were lost by direct database changes, recovery needs a database operator.
- The Customers list shows the latest 200 accounts; there is no search yet.

## 4. Phase 4: CI and dependency hygiene

**Correction to Day 37 F7.** Day 37 reported `pnpm audit --prod` clean. That result was true and misleading: GitHub's
advisory database lists, for **Next.js 16.5.1**, **five high and three moderate** advisories published 2026-12-15 and fixed in
**16.5.2**. High: credential disclosure via Server Action redirect chains, exposure of private build artifacts through an
unsafe `distDir`, a denial of service in HEAD handling of streaming Route Handlers, and two image-optimization denial-of-
service issues (a crafted TIFF; self-hosted optimization). Moderate: cross-site scripting via cross-origin link prefetch,
an authorization bypass in the middleware/proxy via duplicate query parameters, and Turbopack font fetching trusting
compromised certificate authorities. Not all apply to APORIA's setup (it does not set `distDir` and its proxy is only an
optimistic gate, with every protected path re-checked on the server), but the framework version should not stay behind.
`pnpm audit` reports **nothing** for any of them, even now. The audit command alone is therefore not a vulnerability check.

| Item | Decision |
|---|---|
| Next.js 16.5.1 to **16.5.3** | **Applied** (patch on the same minor; 16.5.2 carries the security fixes, 16.5.3 is a backport release with no security changes). `eslint-config-next` moved with it. The lockfile diff is limited to those two packages. Full regression passed (section 7) |
| Prisma CLI `effect <= 3.22.0` (ReDoS, `Schema.TemplateLiteral`) | **Not changed.** It is reachable only through `prisma` (a devDependency) to `@prisma/config`, which pins `effect@3.20.0` exactly. `pnpm why effect --prod` shows nothing, the build's file trace contains no `effect`, and there is no application input into Prisma's config loader. No stable Prisma release carries a fix (the only newer tag is an 8.0 release candidate), and forcing a override on a vendor's exact pin was judged riskier than the advisory. Re-check when Prisma ships a patch |
| Other outdated packages (Playwright 1.65.2 to 1.66.1, Tailwind 4.3.3 to 4.3.5, `lucide-react`, `motion`, etc.) | Not updated: no advisory, no need; Dependabot will propose them in a grouped PR |
| CI `dependencies` job | `pnpm audit --prod --audit-level=high` **blocking**; full `pnpm audit --audit-level=high` **informational** (currently shows the `effect` item). Comment in the workflow records why the audit is only a backstop |
| `.github/dependabot.yml` | npm (pnpm lockfile) and GitHub Actions, weekly, minor/patch grouped, framework majors (Next, React, Prisma) excluded from bot PRs |
| **Repository settings (not changed, need you)** | Dependabot alerts and Dependabot security updates are **disabled** on `ppp07/ecommerce-platform` (checked read-only with the GitHub API). Enable them: they would have flagged the Next.js advisories that `pnpm audit` missed. Branch protection on `main` could not be confirmed with the available token |

The new workflow file passes `actionlint`; the two new jobs have not run on GitHub yet (nothing was pushed).

## 5. Phase 5: Neon and deployment readiness (first pass; see section 11 for what was then done)

Method: the committed `neon.ts` (branch policy), the Neon CLI's `branches list` (control-plane metadata, no connection
strings), and the project's own guarded `pnpm db:status` against the allow-listed `dev` branch (migration status only,
hosts masked). No env file, `.neon` file or credential was opened or printed; no production connection was made.

| Branch | State |
|---|---|
| `dev` (`br-long-surf-bit74idx`) | **Exists, ready.** It is a *new* branch: created 2026-12-15 07:52 UTC, the day the original (`br-steep-dust-bixdx7nn`, Day 22.5) was due to expire. **Expires 2026-12-22 07:52 UTC**, three days from today, because `neon.ts` gives every new non-default branch a 7-day TTL. It has the six earlier migrations applied; **`20261219000000_user_status` is pending** |
| `production` (default, `br-bitter-lab-binuyft7`) | Exists, ready, created 2026-12-08, never expires. **Not contacted:** whether it holds migrations or data is unknown |

Consequences to know about:
- Until the new migration is applied to `dev`, the Day 38 code cannot authenticate against it (Prisma selects the new
  columns on every user query), so a local `pnpm dev` pointed at Neon `dev` will fail on sign-in and the admin console.
  This was **not** applied: migrating a Neon branch is outside Day 38's authorization.
- The Day 22.5 audit's branch ID and the Day 37 report's "may have expired" are now answered: it expired and was recreated.

Safe next steps (none performed; each needs your go-ahead, in this order):
1. **Decide the lifetime of `dev`.** Either extend it (`neon branches set-expiration dev ...`) before 2026-12-22, or exempt
   `dev` in the `neon.ts` policy so it stops expiring, or accept expiry and rebuild.
2. **Apply the pending migration to `dev` only**: `pnpm db:status`, then `pnpm db:migrate` (the guard refuses anything
   but an allow-listed branch; the SOC-Lite auto-mode rule also forbids doing this on any other branch). Then
   `pnpm test:db` there.
3. **If `dev` is lost:** `neon checkout dev --create` (7-day TTL by policy), `pnpm db:migrate`, `pnpm db:seed`. Schema is
   in git and data is reproducible by the seed, so nothing of value lives only there (test accounts use the
   `aporia-test.example` domain and clean themselves up).
4. **Before any production work (Day 39 plan):** a Neon restore point on `production`; a separate Preview branch per
   environment; migrations from the release pipeline with the direct URL, never from a laptop; a seeded or otherwise
   populated branch for the build (Day 37 F1).
5. Never run `pnpm db:seed` against a database with real catalogue edits (it overwrites seeded products).

## 6. What changed (files)

Application: `prisma/schema.prisma`, new migration `20261219000000_user_status`, `src/lib/permissions.ts`,
`src/lib/auth/server.ts`, `src/lib/auth/session.ts`, `src/lib/auth/security-hooks.ts`, new
`src/modules/admin/account-status.ts`, `src/modules/admin/actions.ts`, new
`src/components/admin/account-status-control.tsx`, `src/app/admin/(console)/customers/page.tsx`,
`src/components/account/auth-forms.tsx`, `src/components/admin/admin-login-form.tsx`, `scripts/admin/bootstrap.ts`.
Tests: new `tests/journeys/account-disable.spec.ts`, new `tests/db/account-status.spec.ts`, fixed
`tests/db/catalogue.db.spec.ts`. Repository: `.gitignore`, new `.gitleaks.toml`, new `.github/dependabot.yml`,
`.github/workflows/ci.yml`, `package.json` and `pnpm-lock.yaml` (Next.js and its lint config only).
Docs: this report, `SECURITY.md`, `ADMIN.md`, `AUTH.md`, `DATABASE.md`, `PHASE-7-CONTEXT.md`. APORIA has no
`KNOWN-LIMITATIONS.md`; its known limitations live in `SECURITY.md`, which was updated (4, 4a, 4b).

## 7. Verification (clean worktree with no `.env.local`, throwaway local Postgres 17, Next.js 16.5.3)

| Check | Result |
|---|---|
| `pnpm lint`, `pnpm typecheck` | clean |
| `pnpm build` | success |
| `pnpm test:e2e` (desktop and mobile) | 127 passed, 5 skipped by design (unchanged from Day 37) |
| `pnpm test:db` | **66 passed** (56 before plus 10 new); six consecutive runs with retries off, none flaky |
| `pnpm test:journeys` | **62 passed** (57 before plus 5 new), 63 lab-only skipped by design |
| `pnpm test:soc` (mock receiver, event contract) | 6 passed |
| `pnpm audit --prod --audit-level=high` | passes (but see section 4: it cannot see the Next.js advisories) |
| `pnpm audit --audit-level=high` | exit 1: the `effect` tooling advisory only (informational job) |
| Gitleaks, all refs, with `.gitleaks.toml` | 0 findings |
| Migration over existing rows | verified |
| Workflow YAML | `actionlint` clean, both YAML files parse |
| Not run | the lab suites that need a live SOC-Lite (attack simulation, incident lifecycle, final demo, SOC-Lite end to end); the two new CI jobs on GitHub; anything against Neon beyond `db:status`; any deployment |

## 8. Still not ready to deploy

Remaining from Day 37, unchanged by Day 38: F1 (the build needs a reachable, seeded database), F2 (auth base URL and
secure cookies depend on optional variables), F3 (no central environment validation), F4 (no error pages or monitoring),
F8 (legal pages and SEO), F9 (no cleanup of expired rows), F10 (client-IP trust unverified on a real host), F11 (HSTS
subdomain decision), F12 (no scheduler for the outbox drain), F13 (SOC-Lite not deployed, so no monitoring at launch).
Real email, real payments and a Vercel deployment remain unverified or absent. Newly opened by Day 38: apply the new
migration to `dev` (and later to any other branch) before the code is used with it; enable Dependabot alerts.

## 9. Corrections to the Day 37 report (original preserved)

- **F5** (accounts cannot be disabled): implemented in this change.
- **F6** (repository hygiene): `.mcp.json` ignored, secret scan added to CI, Dependabot configured, history scanned
  (clean); Dependabot *alerts* still need to be enabled by you.
- **F7**: the "production audit clean" statement is superseded by section 4; Next.js is now 16.5.3.
- **DATABASE.md drift** noted on Day 37 (the missing `security_outbox` row) is fixed alongside the new migration row.
- The Day 37 "Neon `dev` may have expired" item is answered in section 5.

## 10. Decisions for you

1. Enable Dependabot alerts and security updates on the GitHub repository (settings).
2. Extend, exempt or let `dev` expire before 2026-12-22, and authorize applying the pending migration to `dev`.
3. Authorize committing the Day 38 work; it is currently uncommitted on this branch.
4. Whether `dev` should keep a 7-day TTL at all while the database work (Day 39) is under way.

## 11. Finalization (second authorization)

### 11.1 Commits (nothing pushed)

| Commit | Contents |
|---|---|
| `c3ff8c8` | (Day 37, preserved) audit report and Phase 7 context |
| `fa6ea6c` | `chore(security)`: `.gitignore` (`.mcp.json`), `.gitleaks.toml` |
| `c7c299c` | `ci(deps)`: `ci.yml` (gitleaks and dependency-audit jobs), `dependabot.yml`, Next.js 16.5.3 in `package.json` and the lockfile |
| `92ddb86` | `feat(auth)`: account disable: schema, migration `20261219000000_user_status`, permission, auth hook/session/service/action, Customers UI, sign-in forms, `admin:promote`, and both new test specs |
| `caeb5a6` | `test(db)`: `NEON_BRANCH` restore fix in `catalogue.db.spec.ts` |
| `4063b54` | `docs`: this report (first pass), `SECURITY.md`, `ADMIN.md`, `AUTH.md`, `DATABASE.md`, `PHASE-7-CONTEXT.md` |
| (the commit containing this section) | `docs`: finalization results |

Before committing: the full diff was read; `.gitignore` and `.gitleaks.toml` were checked; no env file, `.neon`,
`.mcp.json`, `.data`, `.next`, test output or other generated artifact was untracked or staged; the migration and both
specs are included. One report statement was corrected (the 390 px layout was measured, not reviewed by eye).
No amend, rebase or history rewrite.

### 11.2 Dependabot (public repository `ppp07/ecommerce-platform`)

Enabled and verified with the GitHub API: **Dependabot alerts: enabled** (not paused); **Dependabot security updates:
enabled**; secret scanning and push protection were already enabled. The committed `.github/dependabot.yml` (version
updates, grouped minor/patch, framework majors excluded) was preserved but is **not active until it reaches the default
branch**. Nothing is auto-merged and no update was applied. When security-update PRs appear they are to be read against
release notes and tested, not merged blindly (section 4: `pnpm audit` is not a reliable check). No alerts had populated
yet when checked a few seconds after enabling; alerts are computed asynchronously from the default branch, which still
has Next.js 16.5.1, so expect Next.js alerts to appear until this branch is merged.

### 11.3 Branch protection on `main`: current state and proposal (not changed)

**Current state: none.** `main` reports `protected: false`, no branch-protection rule exists and there are no rulesets.
Anyone with write access can push to `main`, force-push it or delete it, and CI is advisory only.

Proposed configuration (to be reported and approved before it is applied):
- Require a pull request before merging; **0 required approvals while the project has one maintainer** (raise to 1 when
  there is a second reviewer); dismiss stale approvals; require conversation resolution.
- Required status checks, **strict (branch must be up to date)**: `check` (the main job has no display name, so its
  context is `check`), `Secret scan (gitleaks)`, `Dependency audit`. These names only become selectable after the jobs
  have run once on GitHub, so this has to follow the first push of this branch.
- Block force pushes and branch deletion. Do **not** require linear history (merge commits are the project's convention).
- Include administrators once the checks are stable, so the rules apply to the owner too.

### 11.4 Neon `dev` branch

| Item | Result |
|---|---|
| Branch identified | `dev`, ID `br-long-surf-bit74idx`, state ready, created 2026-12-15 07:52 UTC; it is **not** the default branch (`[default]` is `production`, `br-bitter-lab-binuyft7`) |
| Action | expiration changed by branch **ID** to **2027-01-17T23:59:59Z** (29 days, covering Stage 2 and keeping an expiry as hygiene; was 2026-12-22). Not removed entirely; to exempt it instead, run `neon branches set-expiration br-long-surf-bit74idx` with no date |
| Verified afterwards | `neon branches list`: `dev` expires 2027-01-17; `production` unchanged, never expires |
| Production | not modified, not connected to; its connection string was never requested |

### 11.5 Migration `20261219000000_user_status` applied to `dev` only

- **Target verification (no secret printed):** the app's configured `DATABASE_URL` and `DATABASE_URL_UNPOOLED` hosts were
  compared in memory against the host of `dev` (obtained by branch ID) and both match it; `NEON_BRANCH` is `dev`; the
  project's guard accepted branch `dev`. Production was not the target.
- **Pre-checks:** the migration files were identical to the committed ones; the SQL contains no `DROP`, `TRUNCATE`,
  `DELETE` or `ALTER COLUMN`; `prisma migrate status` showed it was the single pending migration of 7.
- **Result:** applied successfully; `prisma migrate status`: "Database schema is up to date".
- **Data integrity (counts only, before and after, same query):** 4 users (all CUSTOMER, no administrator exists on `dev`),
  5 sessions, 4 accounts, 5 categories, 25 products, 50 images, 125 specs, 25 inventory rows, 1 cart, 0 orders. **Every
  count was identical after the migration.** All 4 users are `ACTIVE` with no disable markers.
- **Behaviour against `dev`:** `pnpm test:db`: 65 passed, 1 skipped (the concurrent-disable test, which by design only
  runs on a throwaway database); journeys `account-disable` (5) and `auth` (12): **17 passed** (sign-in, session persistence
  across reloads, sign-out revocation, wrong-password and unknown-email messages, password reset, rate limiting, and a
  disabled customer, staff member and administrator, using disposable `@aporia-test.example` accounts and promotion done
  directly in the database). No real account was touched and no administrator account was created. After the runs the
  4 original users were unchanged and the test accounts were gone.
- **Side effect to know about:** the `dev` environment has a SOC-Lite receiver configured (13 events were already marked
  `SENT` before today), so the journeys' test-account activity produced **56 more security events, all `SENT`**, to
  that receiver. I did not read the configuration, so I cannot say which SOC-Lite instance that is. If it is your local
  one, its dataset now contains events from `aporia-test.example` accounts (pseudonymised handles, no emails or
  passwords). `rate_limits` also grew by 69 counters. Nothing on `dev` was deleted to tidy this up. To avoid repeating it,
  set `SOC_LITE_ENABLED=0` in the shell when running suites against `dev`; all remaining validation used a throwaway database.
- **Recovery path (not needed):** the migration is purely additive. If it ever had to be undone on a branch, the safe
  route is a Neon restore point or `neon branches restore`, then re-applying; do not hand-edit `_prisma_migrations`.

### 11.6 Final validation

Run on a fresh checkout of the committed `HEAD` (no `.env.local`), throwaway Postgres 17, integration off. The e2e
(127 passed, 5 skipped) and SOC mock (6 passed) suites were not repeated: nothing they cover changed after their passing
run in section 7, and the committed code is the code that passed.

| Step | Result |
|---|---|
| install (frozen lockfile), Prisma generate, migrate (all 7), seed | pass |
| `pnpm lint` | pass |
| `pnpm typecheck` | pass |
| `pnpm build` (Next.js 16.5.3) | pass |
| `pnpm test:db` | **66 passed** (includes the concurrent-disable race test, which runs here because the database is local and empty) |
| journeys `account-disable` | **5 passed** |
| `pnpm audit --prod --audit-level=high` | pass (the registry feed does not know the Next.js advisories; see section 9) |
| Gitleaks, all refs, with `.gitleaks.toml` | 63 commits scanned, **no leaks found** |
| Against Neon `dev` (11.5) | `test:db` 65 passed / 1 skipped; journeys `account-disable` + `auth` 17 passed |

### 11.7 Remaining limitations and blockers

- **Not pushed:** the new CI jobs and Dependabot version updates have not run on GitHub; they cannot be seen working
  until this branch is pushed (needs your authorization).
- **Branch protection is off** (proposal above).
- The Day 37 blockers F1 to F4 and F8 to F13 are unchanged (section 8). Highest impact: F1 (build needs a seeded
  database), F2 (auth base URL and secure cookies), F3 (no environment validation), F4 (no error pages or monitoring),
  F13 (no SOC-Lite monitoring at launch).
- `dev` has **no administrator account**, so the admin console cannot be used on it until one is created with
  `pnpm admin:bootstrap` (needs your decision and a password you choose; not done).
- The `dev` branch now expires 2027-01-17; it is a development branch and still carries a TTL.
- The SOC-Lite events sent during the `dev` test run (11.5).
- Real email, real payments and any deployment remain unverified or absent.
