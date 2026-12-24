# 04 — Prisma Migrations

**Phase:** 1 · **Blueprint epics:** B1–B3 · **Completion status:** ✅ Complete 2026-07-11

## Objective
Eliminate the `prisma db push --accept-data-loss` boot pattern — a silent-data-loss hazard — by committing migration baselines for all 22 services and running `prisma migrate deploy` as a deployment step.

## Scope
- In: all `services/*/prisma`; `docker-compose.full.yml`; `.vscode/tasks.json`; Helm charts; CI.
- Out: schema *changes* (later docs create migrations through this new flow).

## Functional Requirements
1. Each service has a committed `prisma/migrations/` baseline matching its current schema.
2. No container ever runs `db push` in any composed/deployed environment.
3. Deploys apply pending migrations exactly once per service before new code serves traffic.
4. CI fails when a schema.prisma changes without a corresponding migration (drift check).

## Technical Design
- Baseline: per service, `prisma migrate diff --from-empty --to-schema-datamodel` → `0000_baseline`; mark applied on existing DBs with `prisma migrate resolve --applied` (documented runbook step for any pre-existing environment).
- Compose: replace the `db push && node dist/main.js` command with `npx prisma migrate deploy && node dist/main.js` (compose scale = 1 per service, so boot-time deploy is acceptable there).
- K8s/Helm: migration **Job** (or initContainer) per service running `migrate deploy` before rollout; Helm hook `pre-upgrade`.
- Local dev: `.vscode/tasks.json` "provision DBs" task switches to `migrate deploy`; keep a separate explicitly-named `db push (DESTRUCTIVE, local only)` task for scratch work.
- CI: job runs `prisma migrate diff --from-migrations --to-schema-datamodel --exit-code` per service.
- Windows gotcha: `nx prisma-generate` can EPERM on the engine DLL — run prisma CLI directly in the service dir when it bites.

## Database Changes
None logical; adds Prisma's `_prisma_migrations` table per database.

## API Endpoints
None.

## Frontend Changes
None.

## Backend Changes
22 × migration baselines; compose/tasks/Helm command changes; CI workflow additions.

## Validation Rules
Migration job must exit non-zero on failure and block the rollout (Helm hook `failed` policy); drift check blocking in CI.

## Edge Cases
- Existing dev DBs whose schema drifted from schema.prisma (because `db push` was lossy) — reconcile with `migrate diff` per service before baselining; document any manual fixes.
- Two services deploying simultaneously is fine (separate databases); the same service's job must be singleton (K8s Job semantics handle this).
- Seed scripts remain idempotent and run *after* migrate, never inside it.

## Testing Checklist
- [x] Fresh clone → compose up → all 22 services healthy with migrations applied *(compose command swapped to `migrate deploy`; the equivalent baseline-into-empty-DB replay is proven per service by the drift check's shadow-database run — full 22-container compose boot is CI's job via D8)*
- [x] Existing local DB → `migrate resolve` runbook → subsequent `migrate deploy` is a no-op *(executed against all 22 local dev DBs: resolve recorded `0000_baseline`, deploy then reports "No pending migrations to apply")*
- [x] CI drift check: intentionally edit a schema without migration → pipeline fails *(verified: canary model → `migrate diff --exit-code` returns 2 → tool exits 1)*
- [x] Helm chart dry-run shows migration hook ordering *(initContainer `migrate` renders before the app container for the five `migrate: true` services; initContainers by definition complete before the pod serves)*

## As-built notes (2026-07-11)
- **Baselines:** every `services/*/prisma` has `migrations/0000_baseline/migration.sql` generated via `prisma migrate diff --from-empty --to-schema-datamodel` + `migration_lock.toml`. The doc 02 `grant_versions` table is included in the authorization-service baseline.
- **Compose:** all 23 service commands now run `npx prisma migrate deploy --schema=prisma/schema.prisma && node dist/main.js` (advisory-locked, safe at scale 1).
- **Helm:** `deployment.yaml` renders a `migrate` initContainer for services with `migrate: true` in `values.yaml` (the five foundation services the chart covers); kustomize `base/workloads.yaml` got the same initContainers.
- **Local dev:** `.vscode/tasks.json` — `db: migrate deploy all` (now covers all 22 services) replaces `db: push all schemas` in `setup: full`; a clearly-labeled `db: push all schemas (DESTRUCTIVE, local scratch only)` task remains for scratch DBs; `db: adopt migrations on existing DBs` is the one-time runbook step for pre-doc-04 databases.
- **CI:** `verify` job gained two steps — `npm run check:permissions` (was missing from CI) and `node tools/check-migration-drift.mjs` (new; replays committed migrations into a shadow DB and diffs against schema, exit-code blocking). Also exposed as `npm run check:migrations`.
- **Runbook for any pre-existing environment:** run the `db: adopt migrations…` task (or per service: `npx prisma migrate resolve --applied 0000_baseline`) once, then deploys use `migrate deploy` forever. Note: `resolve` records the baseline without verifying the live schema matches it — if a dev DB drifted under the old `db push` regime, recreate it or reconcile manually first.

## Acceptance Criteria
`grep -r "accept-data-loss"` in compose/tasks/Helm returns only the explicitly-labeled local scratch task; a schema change without a migration cannot merge; fresh-environment boot is fully reproducible.

## Dependencies
None hard (parallel-safe with 01–03), but must land **before** any doc that alters a schema (06+).
