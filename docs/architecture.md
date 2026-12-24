# AKechi CRM — Architecture

AKechi CRM is a cloud-native, multi-tenant CRM platform built as a set of
independently deployable services in an Nx monorepo. This document describes the
system at the [C4](https://c4model.com) Context and Container levels, the
cross-cutting principles, and how requests flow through the platform.

- **Data model** (ER diagrams per service): [data-model.md](./data-model.md)
- **Runtime flows** (sequence diagrams): [sequences.md](./sequences.md)
- **Deployment** (Docker / AKS / Helm / Terraform): [deployment.md](./deployment.md)
- **API reference** (exported OpenAPI specs): [openapi/](./openapi/)

---

## Principles

| Principle | How it's realized |
| --- | --- |
| **Database-per-service** | Each service owns a private Postgres database; no service reads another's tables. Cross-service data flows via API calls or domain events. |
| **Single public entry** | Only the **API gateway** (and the four BFFs — portal/admin/customer/marketing) are exposed. Every service is cluster-internal. |
| **Stateless services** | All state lives in Postgres/Redis; services scale horizontally behind the gateway. |
| **Standard response envelope** | Every endpoint returns `{ success, message, data, errors, meta }`. |
| **Tenant isolation** | The gateway resolves the tenant and stamps `x-tenant-id` from the validated JWT; services scope every query by tenant. |
| **Defense in depth** | JWT validation + header sanitization at the gateway, RBAC at the authorization service, immutable audit at the audit service. |
| **Versioned API** | All routes are served under `/api/v1`. |

---

## Level 1 — System Context

```mermaid
C4Context
    title System Context — AKechi CRM

    Person(admin, "Admin / Operator", "Manages tenants, users, roles, audits via the console")
    Person_Ext(apiClient, "Programmatic Client", "Integrations calling the public API directly")

    System_Boundary(rc, "AKechi CRM Platform") {
        System(web, "Admin Console", "Next.js BFF admin UI (one of four BFFs — portal/customer/marketing omitted here for brevity)")
        System(gateway, "API Gateway", "Single API entry: authN, tenant resolution, rate limit, reverse proxy")
    }

    System_Ext(smtp, "Email Provider", "SMTP / transactional email")

    Rel(admin, web, "Uses", "HTTPS")
    Rel(web, gateway, "Proxies API calls", "HTTPS + JWT")
    Rel(apiClient, gateway, "Calls", "HTTPS + JWT")
    Rel(gateway, smtp, "Delivers mail (via notification service)", "SMTP")
```

The browser only ever talks to a **BFF** (`apps/portal`, `apps/admin`,
`apps/customer`; `apps/web` was deprecated and deleted in doc 15): each holds
tokens in httpOnly cookies and proxies every API call to the gateway
server-side. Programmatic clients call the gateway directly with a bearer token.

---

## Level 2 — Containers

```mermaid
C4Container
    title Container Diagram — AKechi CRM

    Person(admin, "Admin / Operator")
    Person_Ext(apiClient, "Programmatic Client")

    System_Boundary(rc, "AKechi CRM Platform") {
        Container(web, "Admin Console", "Next.js / React", "Admin UI + BFF; httpOnly-cookie sessions (one of four BFFs — portal/customer/marketing omitted here for brevity)")
        Container(gateway, "API Gateway", "NestJS", "JWT validation, tenant resolution, rate limiting, reverse proxy")

        Container(identity, "Identity Service", "NestJS + Prisma", "Auth, sessions, MFA, API tokens")
        Container(tenant, "Tenant Service", "NestJS + Prisma", "Tenants, domains, settings, branding, features, subscriptions")
        Container(authz, "Authorization Service", "NestJS + Prisma", "RBAC: permissions, roles, assignments, permission engine")
        Container(audit, "Audit Service", "NestJS + Prisma", "Immutable audit + login logs, change diffs")
        Container(notification, "Notification Service", "NestJS + Prisma", "Templates, queued delivery, retries, DLQ")

        ContainerDb(idDb, "identity db", "PostgreSQL", "")
        ContainerDb(tnDb, "tenant db", "PostgreSQL", "")
        ContainerDb(azDb, "authorization db", "PostgreSQL", "")
        ContainerDb(auDb, "audit db", "PostgreSQL", "")
        ContainerDb(nfDb, "notification db", "PostgreSQL", "")
        ContainerQueue(redis, "Redis", "BullMQ", "Notification queue + retries/DLQ")
    }

    System_Ext(smtp, "Email Provider")

    Rel(admin, web, "Uses", "HTTPS")
    Rel(apiClient, gateway, "Calls", "HTTPS + JWT")
    Rel(web, gateway, "Proxies", "HTTPS + JWT")

    Rel(gateway, identity, "Routes /auth,/users,/sessions", "HTTP")
    Rel(gateway, tenant, "Routes /tenants", "HTTP")
    Rel(gateway, authz, "Routes /roles,/permissions", "HTTP")
    Rel(gateway, audit, "Routes /audit", "HTTP")
    Rel(gateway, notification, "Routes /notifications", "HTTP")

    Rel(identity, idDb, "Reads/Writes", "SQL")
    Rel(tenant, tnDb, "Reads/Writes", "SQL")
    Rel(authz, azDb, "Reads/Writes", "SQL")
    Rel(audit, auDb, "Reads/Writes", "SQL")
    Rel(notification, nfDb, "Reads/Writes", "SQL")
    Rel(notification, redis, "Enqueues / consumes", "BullMQ")
    Rel(notification, smtp, "Sends", "SMTP")
```

### Containers at a glance

| Container | Tech | Port | Owns | Notes |
| --- | --- | --- | --- | --- |
| Admin Console | Next.js 16 / React 19 | 3200 | — | BFF; browser-only entry (portal 3100, customer 3400, marketing 3300 are the other three BFFs, omitted from the diagrams above for brevity). |
| API Gateway | NestJS | 8080 | — | Public API entry; reverse proxy. |
| Identity | NestJS + Prisma | 3001 | `identity` db | Argon2 passwords, refresh-token rotation, TOTP MFA. |
| Tenant | NestJS + Prisma | 3002 | `tenant` db | Tenant resolution by slug/domain. |
| Authorization | NestJS + Prisma | 3003 | `authorization` db | Wildcard permission engine (`crm.lead.*`). |
| Audit | NestJS + Prisma | 3004 | `audit` db | Append-only; no update/delete API. |
| Notification | NestJS + Prisma | 3005 | `notification` db | Provider pattern; sync or BullMQ driver. |

---

## Shared packages

| Package | Responsibility |
| --- | --- |
| `@rocketcrm/common` | Response envelope, exception filter, response interceptor, correlation-id middleware, pagination, structured logger. |
| `@rocketcrm/contracts` | Event-name catalog, integration-event shape, shared enums. |
| `@rocketcrm/config` | Zod env schema fragments + `createEnvValidator`. |

---

## Cross-cutting request lifecycle

1. **Web → Gateway** — the browser calls its BFF's `/api/**` route; the BFF
   attaches the access-token cookie and forwards to the gateway.
2. **Gateway** — validates the JWT, strips client-supplied identity headers
   (anti-spoofing), injects `x-user-id` / `x-tenant-id`, applies rate limits, and
   reverse-proxies to the matched upstream.
3. **Service** — scopes all work by `x-tenant-id`, returns the standard envelope.
4. **Events** — state-changing actions publish domain events
   (`@rocketcrm/contracts`) consumed by the audit and notification services.

See [sequences.md](./sequences.md) for the detailed flows.

### `rc_user` cookie — display-only

Every BFF (portal/admin/customer) writes an `rc_user` cookie alongside the
httpOnly access/refresh token cookies at login. It is a **cache of the
session's display fields (name, roles, permission list), not an
authorization source** — it exists purely so the shell can render nav/button
gating without a round-trip to `GET /api/auth/session`. It is itself
httpOnly (client JS reads it only indirectly via that endpoint), but it can
lag a live permission change until doc 08's permVersion-drift check catches
up, so no server-side code may treat it as authoritative. Every business-service
call is independently re-authorized by the gateway/authz stack (docs 02–03)
regardless of what this cookie says.
