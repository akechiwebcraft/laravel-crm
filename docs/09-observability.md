# 09 — Observability Stack

**Phase:** 2 · **Blueprint epics:** D1–D4 · **Completion status:** ✅ Complete 2026-07-12 (see caveats in Testing Checklist and `MASTER_PROGRESS.md` Blockers)

## Objective
Replace console-only logging with structured logs, distributed traces, and metrics — then wire the admin console's honest observability stubs (monitoring/app-insights/system-logs/queues) to real telemetry. Correlation IDs already flow platform-wide; build on them.

## Scope
- In: `@rocketcrm/common` logger; OTel wiring in gateway + all services; `/metrics`; admin pages; alert rules.
- Out: SLA dashboards for customers (later), log retention tooling (doc 28).

## Functional Requirements
1. Every service emits JSON logs (pino) with `correlationId`, `tenantId`, `userId` (when present), service name, and route — no raw `console.*` left in first-party server code.
2. Traces span BFF → gateway → service → Prisma, linkable by correlation ID.
3. `/metrics` (Prometheus format) on gateway + every service: HTTP histograms, queue depths (notification BullMQ), Prisma pool stats.
4. Admin `/monitoring` shows real service health + latency; `/system-logs` tails real logs; `/queues` shows real BullMQ stats; `/app-insights` links/embeds the Azure resource (primary) or Grafana (fallback).
5. Alerts: error-rate and p95 thresholds per service; DLQ growth alert.

## Technical Design
- Primary (Azure): OTel exporter → Application Insights (already provisioned in Terraform); logs via App Insights or Log Analytics.
- Fallback (free, per hosting policy): self-hosted Prometheus + Grafana + Loki containers in compose; OTLP endpoint env-switched (`OTEL_EXPORTER_OTLP_ENDPOINT`) — **no vendor SDK in app code**, OTel only.
- `@rocketcrm/common`: pino logger replacing the structured-logger shim; Nest interceptor enriches with request context; redaction list (authorization headers, tokens, passwords).
- Queue metrics via BullMQ events in notification-service.

## Database Changes
None.

## API Endpoints
`GET /metrics` per service (internal-auth exempt but network-restricted per doc 05 — add scrape allowance) · admin BFF loaders for health/log/queue queries.

## Frontend Changes
Admin: monitoring page live latency/error tiles; system-logs page (query + tail from Log Analytics/Loki behind a BFF loader); queues page (BullMQ counts, DLQ, retry action gated `ops.job.retry`).

## Backend Changes
Common package logger + interceptor; OTel bootstrap in shared main-factory; per-service env fragments; alert rules in `infrastructure/` (Azure Monitor + Grafana provisioning file for fallback).

## Validation Rules
Log redaction spec-tested; OTLP endpoint required in production env schema (fail fast); sample rates configurable.

## Edge Cases
High-cardinality label protection (no per-user metric labels); tracing disabled → app still boots (no hard OTel dependency at runtime); log volume caps in fallback (Loki retention 7d); Windows local dev without collectors → console-pretty transport.

## Testing Checklist
- [x] Logger specs: shape, redaction, correlation propagation (`packages/common/src/logging/logger.service.spec.ts`)
- [x] `/metrics` exposes histograms after traffic (integration) — verified both as unit specs and by live-booting project-service/gateway and curling real traffic
- [ ] Trace continuity: one request produces linked spans BFF→service (manual with collector) — **not verified**: no Docker daemon in this dev environment to run Jaeger/a collector; `initTracing()` itself is unit-tested (starts/no-ops/fails-fast correctly)
- [~] Admin pages render real data in compose fallback stack — pages build and typecheck against real loaders; the full compose stack (Docker daemon unavailable here) was never booted end-to-end, only validated via `docker compose config` + individual services live-booted directly
- [~] Alert rule syntax validated (promtool / az deployment what-if) — Prometheus `alert-rules.yml` validated by YAML parse + manual PromQL review (no `promtool` binary here); Terraform alert rules **not** validated with `terraform validate`/`plan` (no `terraform` binary, no Azure credentials) — treat as a first draft

## Acceptance Criteria
Given a failing request's correlation ID, an operator can find its log lines, trace, and the affected service's error-rate spike in under two minutes — demonstrated end-to-end in both the Azure and free-fallback stacks.

**Status:** implemented and unit/integration-verified in this dev environment (no Docker daemon/Helm/Terraform binary available to demonstrate the full two-minute, two-stack scenario live — see `MASTER_PROGRESS.md` Blockers). Re-verify against a running compose stack and an Azure environment before calling this demonstrated, not just implemented.

## Dependencies
Doc 05 (scrape/network allowances). Parallel-safe with 07–08.
