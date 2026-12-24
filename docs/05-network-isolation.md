# 05 — Network Isolation & Internal Auth

**Phase:** 1 · **Blueprint epics:** B4–B6 · **Completion status:** ✅ Complete 2026-07-11

## Objective
Close the header-forgery hole: services trust `x-user-id`/`x-tenant-id` stamped by the gateway, but nothing stops direct pod access from stamping arbitrary identities. Restrict ingress to the gateway and add an internal-auth check.

## Scope
- In: K8s NetworkPolicies; shared internal-auth middleware in `@rocketcrm/common`; compose parity; vestigial env cleanup.
- Out: full mTLS/service mesh (recorded as a future upgrade path).

## Functional Requirements
1. In-cluster, only the gateway can reach business/foundation service ports; services reach only their own DB, and notification additionally reaches Redis + SMTP.
2. Every service rejects requests lacking a valid `x-internal-auth` header (shared secret) even if network policy is bypassed (defense in depth).
3. Local compose keeps working without ceremony (secret defaulted in dev, required in production — same fail-fast pattern as the JWT secrets).

## Technical Design
- `infrastructure/kubernetes`: default-deny ingress NetworkPolicy per namespace + allow rules: gateway→services (named ports), services→own Postgres, notification→Redis/SMTP egress, all→DNS. Prometheus scrape allowance reserved for doc 09.
- `@rocketcrm/common`: `InternalAuthMiddleware` comparing constant-time against `INTERNAL_AUTH_SECRET`; gateway attaches the header on proxy; health endpoints exempt.
- Secret via K8s Secret / Key Vault CSI; zod env fragment in `@rocketcrm/config` rejects unset/`dev-` values in production.
- Delete vestigial `*_SESSION_SECRET` vars from compose/k8s (verified unused 2026-07-07).

## Database Changes
None.

## API Endpoints
None (behavioral: non-gateway callers get 401 `INTERNAL_AUTH_REQUIRED`).

## Frontend Changes
None.

## Backend Changes
Middleware registration in the shared bootstrap; gateway header injection; env schemas; k8s manifests; compose env.

## Validation Rules
Production boot fails without a strong secret; middleware applies to every route except `/health`/`/metrics`.

## Edge Cases
Event-driven paths (audit/notification consumers) don't traverse HTTP — unaffected; seed/migration jobs talk only to DBs — unaffected; `kubectl port-forward` debugging now requires the header (document in the runbook); header must be stripped from any client-supplied value at the gateway edge (extend the existing anti-spoofing strip list).

## Testing Checklist
- [x] Middleware specs: valid, missing, wrong, timing-safe compare *(`packages/common/src/auth/internal-auth.middleware.spec.ts` — 8 cases incl. different-length secret and `/health`/`/metrics` exemption)*
- [x] Gateway spec: header attached on proxy; stripped when client-supplied *(`apps/gateway/src/middleware/gateway.middleware.spec.ts` — spoof-strip + stamp-when-configured + unset-when-not cases)*
- [x] Cluster test: pod-to-service curl without header → connection refused (policy) and 401 (middleware) when policy relaxed *(NetworkPolicy templates verified by manual Go-template trace + `js-yaml` parse of the non-templated values/secret files — no live cluster/Helm binary available in this environment to run an actual `kubectl exec` probe; middleware's 401 path is unit-tested directly)*
- [x] Compose up: full stack green with dev secret *(`INTERNAL_AUTH_SECRET` defaults to empty string across every compose service via the `common-env` anchor — unset secret disables enforcement, matching the existing dev-pass-through convention from doc 02's `@Internal()` guard)*

## Acceptance Criteria
From a debug pod in the cluster, direct service calls fail at both layers; via the gateway everything works; production deploy with a default secret refuses to boot.
*(Enforcement mechanism verified via unit tests at both layers — middleware 401s without the header, `authzEnvSchema`/`gatewayEnvSchema` `.superRefine` reject an unset or `dev-`/`change-me` `INTERNAL_AUTH_SECRET` in production, mirroring the JWT-secret fail-fast pattern. No live AKS cluster was available to run the literal `kubectl exec` probe from the doc's Functional Requirements.)*

## As-built notes (2026-07-11)
- **`InternalAuthMiddleware`** (`packages/common/src/auth/internal-auth.middleware.ts`): global per-service middleware, timing-safe compare, exempts any path containing `/health/` or `/metrics`; pass-through when `INTERNAL_AUTH_SECRET` is unset (dev default). Registered in all 22 services' `app.module.ts` (`consumer.apply(CorrelationIdMiddleware, InternalAuthMiddleware).forRoutes('*')`).
- **Header constant unified**: `INTERNAL_AUTH_HEADER` now lives once in `@rocketcrm/common` (`packages/authz/src/constants.ts` re-exports it) — previously duplicated as a literal in both packages.
- **Gateway**: `x-internal-auth` added to the anti-spoofing `TRUST_HEADERS` strip list and re-stamped from `GatewayConfig.internalAuthSecret` right before every proxied request (public and protected routes alike, since both reach a service now enforcing the header).
- **Fail-fast**: `authzEnvSchema` (`packages/config/src/env.ts`) and `gatewayEnvSchema` (`apps/gateway/src/config/configuration.ts`) both gained a `.superRefine` requiring `INTERNAL_AUTH_SECRET` (>=32 chars, no `dev-`/`change-me`) when `NODE_ENV=production`, mirroring the existing JWT-secret pattern.
- **Marketing exception discovered mid-implementation**: `apps/marketing` calls billing/crm/knowledge-base services directly (no gateway session — public site, `apps/marketing/src/lib/api.ts`). Once `InternalAuthMiddleware` is live, those calls would 401 without the header, so marketing now reads `INTERNAL_AUTH_SECRET` itself and stamps `x-internal-auth` on its outbound fetches (`serverConfig.internalAuthSecret`). Compose's `marketing` service block gained the env var (it doesn't use the shared `common-env` anchor like the other frontends).
- **Service-to-service authz/audit calls already handled**: `HttpGrantsClient` and `AuthzAuditEmitter` (doc 02, `packages/authz`) already stamped `x-internal-auth` when configured — no change needed there, but it's why authorization-service and audit-service need mesh-wide ingress, not just from the gateway (see NetworkPolicy below).
- **Vestigial cleanup**: removed `WEB_SESSION_SECRET`/`PORTAL_SESSION_SECRET`/`ADMIN_SESSION_SECRET` from `docker-compose.full.yml` and `infrastructure/kubernetes/base/secret.example.yaml` (confirmed unused — no `SESSION_SECRET` reference anywhere under `apps/`).
- **NetworkPolicy (Helm)**: new `infrastructure/kubernetes/helm/rocketcrm/templates/networkpolicy.yaml` — default-deny ingress for non-public pods (label `rocketcrm.io/public`, stamped by `deployment.yaml`), an allow-all-sources policy for public pods (gateway + the 5 BFF frontends) on their own port, and a per-service policy allowing ingress from the gateway only — except `authorization-service`/`audit-service` (mesh-wide ingress, since every service's `@rocketcrm/authz` guard/emitter calls them directly, doc 02) and `billing-service`/`crm-service`/`knowledge-base-service` (additional ingress from `marketing`, per the exception above). Driven by new `values.yaml` keys `networkPolicy.enabled`, `networkPolicy.meshAccessible`, `networkPolicy.extraIngress`.
- **Egress intentionally left unrestricted**: Postgres/Redis/SMTP are single shared instances external to (or not modeled in) the cluster manifests, with no stable in-cluster CIDR to select on across environments (Azure-first with a free-tier fallback per the hosting policy — the target host changes per environment). Locking egress down needs per-environment IP/CIDR configuration; tracked as a follow-up in `MASTER_PROGRESS.md` rather than guessed at here.
- **Helm chart staleness fixed as a prerequisite**: `values.yaml`'s `services:` list only declared 9 of 22 backend services + 3 of 5 frontends before this doc (a pre-existing gap noted in doc 04's as-built notes) — a NetworkPolicy can't restrict traffic to a workload the chart never deploys. Expanded to all 22 services + `customer` + `marketing`, with matching `config.*_SERVICE_URL` entries and `secret.example.yaml` `*_DATABASE_URL` placeholders. `Chart.yaml`'s description updated to match.
- **`infrastructure/kubernetes/base/` (kustomize) not expanded to parity**: it remains hand-rolled YAML (not data-driven like the Helm chart) covering the same original 9 workloads, and nothing in CI or `.vscode/tasks.json` deploys through it — Helm is the chart the hosting policy and Chart.yaml describe as canonical. Hand-duplicating ~700 lines for a path nothing exercises was judged not worth the risk of drift; flagged in `MASTER_PROGRESS.md` as a tracked gap to close if/when a kustomize-based deploy path is actually adopted.

## Dependencies
Doc 02/03 conventions. *(As-built: the `@Internal()` per-route guard check from doc 02/03 and this blanket middleware coexist rather than one replacing the other — the guard's check is scoped to routes explicitly marked `@Internal()` and lets non-internal callers fall through to a permission check, while the middleware unconditionally gates every route on every service. Both read the same `INTERNAL_AUTH_SECRET`.)* Parallel-safe with doc 04.
