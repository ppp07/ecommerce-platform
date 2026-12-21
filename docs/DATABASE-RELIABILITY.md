# Database reliability plan (Day 41; recommendations only)

Nothing here was applied. No Neon project setting, branch, migration or record was changed.

## Branches
- `main` (production, default branch): no TTL, protected from deletion; only the release pipeline migrates it.
- `dev`: the only branch local tooling may touch (`scripts/db/guard.ts`, `DB_ALLOWED_BRANCHES`, default `dev`).
- `preview`: one long-lived branch for all previews, or a branch per pull request created from `dev` (schema + disposable seed data,
  never production data). `neon.ts` already gives non-default branches a 7 day TTL; renew deliberately for the shared preview branch.
- Never point a preview at the production branch.

## Backups and restore
- Confirm the plan's point-in-time restore window (it varies by plan; verify in Neon at the time). Before every production migration
  create a named restore point/branch and note its timestamp in the release record.
- Rehearse a restore into a scratch branch once before launch and time it; record the result in the Day 43 rollback plan.

## Connections
- App runtime: **pooled** URL (`-pooler` host), `DATABASE_POOL_MAX` small (3 to 5) because each serverless instance holds its own pool.
- Migrations and admin scripts: **direct** URL (`DATABASE_URL_UNPOOLED`, already preferred by `prisma.config.ts`); not available to the runtime.
- Use `sslmode=verify-full` explicitly.

## Migrations
Run from a release pipeline step (not from the build, not from a laptop), after a restore point, against the target branch with the
guard allow-list set for that run, forward-only and backwards-compatible with the previous deployed version (expand, deploy, contract).

## Retention (not implemented; policy to decide before launch)
| Table | Candidate rule | Note |
|---|---|---|
| `sessions` | delete where `expiresAt` < now | Safe; indexed |
| `verifications` | delete where `expiresAt` < now | Holds hashed tokens; indexed |
| `rate_limits` | delete rows idle > 1 day | Keyed by `lastRequest` (ms) |
| `security_event_outbox` | delete `SENT`/`DEAD` older than 30 days | Keep `PENDING` |
| `audit_log` | **policy decision**: keep 1 year online, then archive, never silently delete | Legal/security evidence; archive before prune |
| `inventory_movements` | keep (financial/stock history) | |

Implementation sketch for Day 43+: a `pnpm db:prune` script, dry-run by default, `--apply` required, guarded by `assertSafeBranch`,
batched deletes, counts logged, tested inside rolled-back transactions on `dev` with disposable rows. It was deliberately not built
today: it would be unreviewed deletion code and no production retention decision exists yet.
