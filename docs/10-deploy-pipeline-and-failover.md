# 10 — Deploy Pipeline, Staging & Azure/Free Failover

**Phase:** 2 · **Blueprint epics:** D5–D9 · **Completion status:** ✅ Complete 2026-07-12 (see caveats in Testing Checklist and `MASTER_PROGRESS.md` Blockers — no git remote, GH Actions runner, Helm/Terraform binary, or Azure credentials exist in this dev environment, so the pipeline is implemented and unit/structurally verified, not demonstrated live end-to-end)

## Objective
Turn "CI builds images" into a real delivery pipeline: staging environment, post-deploy smoke tests, rollback runbook, Redis-backed rate limiting, and the executable Azure-first/free-fallback policy from blueprint §13.

## Scope
- In: GitHub Actions deploy workflows; staging infra; gateway rate-limit store; failover runbook + drivers.
- Out: multi-region (Phase 5), DR *drills* cadence (started here, program in doc 28).

## Functional Requirements
1. Merge to main → deploy to **staging** (migrations job → rollout → smoke suite) automatically; production deploy is a manual approval on the same artifact.
2. Smoke suite (from doc 11) gates promotion; failure auto-halts with a one-command rollback (`helm rollback` documented + scripted).
3. Gateway rate limiting uses Redis (works behind replicas); limits configurable per route class.
4. Failover runbook exists and is tested: for each dependency, the env-var swap to its free fallback (Postgres→Neon, Redis→Upstash, App Insights→Grafana, Key Vault→GitHub secrets, Blob→R2/MinIO when doc 19 lands).
5. CI proves `docker-compose.full.yml` boots the entire stack (the ultimate fallback) on every main merge.
6. **Autoscaling** (blueprint §13): HPA manifests per service (CPU + memory targets, sane min/max) ship with the staging overlay and are tuned from doc 09's metrics before production enablement.

## Technical Design
- Environments: `staging` + `production` GitHub environments with protection rules; Terraform workspace or overlay for staging (smaller SKUs).
- Workflow: build once → push GHCR+ACR (both registries = registry failover for free) → helm upgrade staging → run smoke → await approval → helm upgrade prod.
- Rate limit: swap the in-memory store in the gateway middleware for a Redis store (reuse the notification Redis; separate logical DB); fail-open *to in-memory* if Redis is down (never hard-fail traffic on limiter loss) with an alert.
- Failover: `infrastructure/failover/RUNBOOK.md` with the swap matrix + `verify.sh` probing each fallback endpoint; alert when any service runs on fallback config (`DEPLOY_PROFILE=fallback` env surfaces in `/health` info).

## Database Changes
None.

## API Endpoints
`/health` payload gains `profile` (azure|fallback|local) for fleet visibility.

## Frontend Changes
Admin monitoring page shows the deploy profile badge per service.

## Backend Changes
Gateway limiter store; health info; workflows; helm values per env.

## Validation Rules
Prod deploy blocked without green staging smoke; compose-boot CI job is required-status; secrets presence validated per environment.

## Edge Cases
Rollback with a just-applied migration → migrations must be backward-compatible one version (rule: additive first, destructive in a later release — document in doc 04's runbook); Redis outage mid-flight (limiter degrades, alert fires); registry outage (second registry); staging data hygiene (seed-only, no prod data).

## Testing Checklist
- [~] Staging deploy from a PR merge end-to-end — `.github/workflows/deploy.yml` authored (build once → GHCR+ACR → staging `helm upgrade` → smoke → manual-approval `production` Environment → prod `helm upgrade` → post-deploy smoke), YAML-validated (`js-yaml` parse + job-dependency-graph review, all 28 matrix images, `needs.build.outputs.tag` reachable from every job that uses it) — **not executed**: this repo has no git remote (no `git init` has ever been run here) and this dev environment has no GitHub Actions runner, Azure credentials, or a real AKS cluster to deploy to
- [~] Forced smoke failure → promotion blocked; scripted rollback restores previous release — `scripts/smoke-test.mjs` unit-verified live in this session against a real HTTP server for both the pass path (`status: up` → exit 0) and the fail path (unreachable target, `status: down`/timeout → exit 1); `rollback-staging-on-failure`/`rollback-production-on-failure` jobs and `scripts/rollback.sh` + `ROLLBACK.md` authored — **not executed** against a real Helm release (no `helm` binary, no cluster)
- [x] Rate-limit behavior verified with 2 gateway replicas (shared counters) — `redis-rate-limit.store.spec.ts` instantiates two independent `RedisRateLimitStore`s against one shared fake-Redis backend and proves the counter is shared (3rd increment across the pair reports `totalHits: 3`), plus fail-open-to-in-memory, recovery, and per-key-window-expiry cases; 6/6 passing
- [~] Compose-boot CI job green; failover `verify.sh` passes against free-tier sandboxes — the CI job (`.github/workflows/ci.yml`, gated to `push`) is authored and YAML-validated; **not executed** (no Docker daemon in this dev environment to run `docker compose up`, and no GitHub Actions runner to observe a real run). `verify.sh` **was** run for real in this session — network-reachability checks against `ghcr.io` passed live (HTTP 401, the correct "reachable, unauthenticated" signal for the Docker Registry v2 API), and the URL-parsing + SKIP/FAIL logic was exercised against both a synthetic unreachable host (correctly FAILs) and no env vars set (correctly SKIPs all sandbox-specific checks) — no real Neon/Upstash/R2 trial accounts exist to test the passing case for those specific fallbacks
- [ ] Restore drill: staging DB from backup (doc D7) with timed RPO/RTO recorded — not performed; requires live Azure access to the Postgres Flexible Server backups (provisioned in Terraform since Phase 0) that this environment doesn't have. Doc 10's own scope says this drill's *cadence* belongs to doc 28 — this doc only had to start it, which is tracked as a `MASTER_PROGRESS` Blocker rather than silently dropped

## Acceptance Criteria
A release goes main→staging→smoke→approved→prod with zero manual kubectl; a simulated Azure Postgres outage is survived in staging by executing the runbook swap to Neon inside the documented time budget.

**Status:** implemented and unit/structurally verified in this dev environment (no git remote, GitHub Actions runner, Helm/Terraform binary, or Azure/Neon/Upstash credentials available to demonstrate the full live scenario — see `MASTER_PROGRESS.md` Blockers). Re-verify against a real GitHub repo with Actions enabled and a real AKS + Neon sandbox before calling this demonstrated, not just implemented.

## Dependencies
Docs 04 (migration jobs), 09 (smoke needs health/metrics), 11 (smoke suite — build the pipeline with a placeholder smoke first if sequencing demands, then wire doc 11's suite).
