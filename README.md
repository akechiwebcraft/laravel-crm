# 🚀 AKechi CRM

> **New here?** Follow [SETUP.md](SETUP.md) to run the CRM (Laravel API in `apps/api`, web app in `apps/web`).
> The rest of this page describes the older microservices version.

Cloud-native, enterprise-grade CRM SaaS platform built with a **microservices architecture**.

This repository is an **Nx monorepo** (npm workspaces) housing independently deployable
NestJS services, a Next.js web app, and shared TypeScript packages.

## Current status

This is the **foundation phase**. Built so far:

| Layer | Status |
| --- | --- |
| Monorepo scaffold (Nx + npm workspaces) | ✅ |
| `packages/common` — response envelope, exceptions, logger, interceptors, filters | ✅ |
| `packages/contracts` — shared DTO/API/event types | ✅ |
| `packages/config` — typed env loading + validation | ✅ |
| Local infra (Docker Compose: Postgres + Redis) | ✅ |
| **Identity Service** — auth, sessions, MFA, tokens, full tests | ✅ |
| **Tenant Service** — tenants, resolution, domains, settings, branding, features, subscriptions | ✅ |
| **Authorization Service** — RBAC: permission catalog, roles, assignments, wildcard permission engine | ✅ |
| **Audit Service** — immutable audit logs, field-level change diffs, login history, event ingestion | ✅ |
| **Notification Service** — channel providers (email/in-app), templates, queue + retry + dead-letter, history, read status | ✅ |
| **API Gateway** — JWT validation, tenant resolution, rate limiting, reverse proxy | ✅ |
| **Local full-stack Docker Compose** (all services + gateway + portal/admin/customer/marketing) | ✅ |
| **CI/CD** — GitHub Actions (lint/typecheck/test/build/e2e + image publish) | ✅ |
| **K8s manifests + Helm chart + Terraform (Azure)** | ✅ authored |
| **Web frontend** — Next.js admin console (BFF auth, tenants/users/roles/audit/notifications) | ✅ |
| **Documentation** — C4 + ER + sequence diagrams (Mermaid), exported OpenAPI specs, deployment/AKS guide | ✅ |

## Repository layout

```text
rocketcrm/
  apps/
    gateway/             # ✅ single public entry: JWT, tenant resolution, rate limit, proxy
    admin/               # ✅ Next.js admin console (BFF: httpOnly cookies, proxies to gateway)
    portal/              # ✅ Next.js business portal (BFF; tenant users)
    customer/            # ✅ Next.js customer portal (BFF; external clients)
    marketing/           # ✅ public marketing site
  services/
    identity-service/    # ✅ auth, sessions, MFA, API tokens
    tenant-service/      # ✅ tenants, resolution, settings, branding, features, subscriptions
    authorization-service/ # ✅ RBAC: permissions, roles, assignments, permission engine
    audit-service/       # ✅ immutable audit logs, change diffs, login history, event ingest
    notification-service/ # ✅ email/in-app providers, templates, queue+retry+DLQ, history
  packages/
    common/              # ✅ cross-cutting NestJS building blocks
    contracts/           # ✅ shared DTOs / API / event types
    config/              # ✅ typed config loader
  infrastructure/
    docker/              # Postgres multi-db init script
    kubernetes/base/     # ✅ raw manifests (kubectl apply -k)
    kubernetes/helm/     # ✅ Helm chart (templated, all services)
    terraform/           # ✅ Azure: AKS, ACR, Postgres, Redis, Key Vault, monitoring
  .github/workflows/     # ✅ CI + image publish
  tools/openapi/         # ✅ offline OpenAPI exporter (Nest preview mode)
  docs/                  # ✅ architecture (C4), data-model (ER), sequences, deployment, OpenAPI specs
```

## Prerequisites

- **Node.js ≥ 20** (tested on v24)
- **npm ≥ 10**
- **Docker Desktop** (for local Postgres + Redis)

## Quick start

```bash
# 1. Install dependencies (root installs all workspaces)
npm install

# 2. Configure environment
cp .env.example .env

# 3. Generate the four secrets that have no usable default.
#    `.env.example` ships these deliberately empty or as "change-me"
#    placeholders, because every service's production env schema rejects both —
#    so `cp .env.example .env && docker compose up` will NOT boot until you run
#    this. That is the guard doing its job, not a bug.
{
  echo "JWT_ACCESS_SECRET=$(openssl rand -hex 24)"
  echo "JWT_REFRESH_SECRET=$(openssl rand -hex 24)"
  echo "INTERNAL_AUTH_SECRET=$(openssl rand -hex 24)"
  echo "SSO_ENCRYPTION_KEY=$(openssl rand -hex 32)"
} >> .env
# PowerShell: use `-join ((1..48) | ForEach-Object { '{0:x}' -f (Get-Random -Max 16) })`
# per value, or run the block above under Git Bash.

# 4. Start local infrastructure (Postgres + Redis)
npm run docker:up

# 5. Apply database migrations + seed for identity-service
npm run identity:migrate
npm run identity:seed

# 6. Run the identity service
npm run identity:dev
# Swagger UI: http://localhost:3001/docs
# Health:     http://localhost:3001/api/v1/health
```

### Admin console

```bash
npm run admin:dev   # http://localhost:3200 (set GATEWAY_URL to override the default http://localhost:8080)
```

The console is a **Backend-For-Frontend**: the browser only ever calls the
Next.js app's own `/api/**` routes, which attach the access token from an
httpOnly cookie and forward to the gateway. No token is ever exposed to client
JavaScript, and the gateway origin stays server-side. Sign in with a workspace
slug (or tenant id), email, and password; MFA is prompted when enabled.

## Workspace commands

```bash
npm run build         # build all projects (nx run-many)
npm run test          # run all tests
npm run lint          # lint all projects
npm run typecheck     # typecheck all projects
npm run format        # prettier write
npm run graph         # open the Nx project graph
```

## Conventions

- **Database-per-service** — no service touches another service's database.
- **API-first** — REST/OpenAPI externally, gRPC + Service Bus events internally (planned).
- **Standard response envelope** — every endpoint returns `{ success, message, data, errors, meta }`.
- **Tenant isolation, RBAC, immutable audit** are first-class concerns across all services.

## Documentation

See [`docs/`](./docs) for the full architecture reference:

- [Architecture](./docs/architecture.md) — C4 Context + Container diagrams, principles, request lifecycle.
- [Data model](./docs/data-model.md) — ER diagrams per service.
- [Runtime flows](./docs/sequences.md) — login/MFA, token refresh, RBAC, event-driven audit/notification.
- [Deployment](./docs/deployment.md) — Docker, Terraform (Azure), AKS via Kustomize/Helm.
- [OpenAPI specs](./docs/openapi/) — exported per-service (`npm run openapi`).
