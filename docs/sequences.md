# AKechi CRM — Runtime Flows

Sequence diagrams for the platform's key paths. Participants:

- **Browser** — the user's browser.
- **Web** — generic label for any Next.js BFF (`apps/portal`, `apps/admin`,
  `apps/customer`; `apps/web` was deprecated and deleted in doc 15). Holds
  tokens in httpOnly cookies.
- **Gateway** — the API gateway (`apps/gateway`).
- **Identity / Tenant / Authz / Audit / Notification** — foundation services.

---

## 1. Login (with optional MFA)

The browser never sees a token: the web BFF exchanges credentials at the gateway
and stores the issued tokens in httpOnly cookies.

```mermaid
sequenceDiagram
    autonumber
    actor Browser
    participant Web as Web (BFF)
    participant Gateway
    participant Tenant
    participant Identity

    Browser->>Web: POST /api/auth/login {tenant, email, password}
    opt tenant is a slug
        Web->>Gateway: GET /api/v1/tenants/resolve?slug=...
        Gateway->>Tenant: proxy (public route)
        Tenant-->>Web: { tenantId }
    end
    Web->>Gateway: POST /api/v1/auth/login {tenantId, email, password, mfaCode?}
    Gateway->>Identity: proxy (public route)
    Identity->>Identity: verify Argon2 hash, check status/lockout

    alt MFA enabled and no/invalid code
        Identity-->>Web: 401 MFA_REQUIRED
        Web-->>Browser: prompt for authenticator code
    else credentials + MFA OK
        Identity->>Identity: open session, issue access + refresh tokens
        Identity-->>Gateway: { accessToken, refreshToken, expiresIn }
        Gateway-->>Web: token pair
        Web->>Gateway: GET /api/v1/auth/me (Bearer access)
        Gateway->>Identity: proxy (validates JWT)
        Identity-->>Web: { userId, tenantId, email }
        Web->>Web: set httpOnly cookies (rc_access, rc_refresh, rc_user)
        Web-->>Browser: 200 { user } (Set-Cookie)
    end
```

---

## 2. Authenticated request with silent token refresh

Every browser call hits the web BFF, which attaches the access cookie and
proxies to the gateway. On a `401` it transparently refreshes once and retries.

```mermaid
sequenceDiagram
    autonumber
    actor Browser
    participant Web as Web (BFF)
    participant Gateway
    participant Identity
    participant Service as Upstream Service

    Browser->>Web: GET /api/v1/tenants  (cookie: rc_access)
    Web->>Gateway: GET /api/v1/tenants  (Bearer access)
    Gateway->>Gateway: validate JWT, strip x-user-id/x-tenant-id, inject from claims
    Gateway->>Service: proxy with x-tenant-id, x-user-id

    alt access token expired
        Service-->>Gateway: 401
        Gateway-->>Web: 401
        Web->>Gateway: POST /api/v1/auth/refresh {refreshToken}
        Gateway->>Identity: proxy
        Identity->>Identity: rotate refresh token (detect reuse)
        Identity-->>Web: new token pair
        Web->>Web: update rc_access / rc_refresh cookies
        Web->>Gateway: retry GET /api/v1/tenants (new Bearer)
        Gateway->>Service: proxy
    end

    Service-->>Gateway: 200 { data, meta }
    Gateway-->>Web: 200 envelope
    Web-->>Browser: 200 envelope
```

---

## 3. RBAC permission check

A protected action resolves the caller's effective permissions (role grants,
with wildcard expansion) before the action proceeds.

```mermaid
sequenceDiagram
    autonumber
    participant Gateway
    participant Authz as Authorization
    participant DB as authorization db

    Gateway->>Authz: POST /api/v1/authorization/check {userId, permission: "crm.lead.delete"}
    Authz->>DB: load user's roles + granted permissions (tenant-scoped)
    DB-->>Authz: ["crm.lead.*", "audit.log.read"]
    Authz->>Authz: match "crm.lead.delete" against grants (wildcard expand)
    alt a grant matches
        Authz-->>Gateway: { allowed: true }
    else no match
        Authz-->>Gateway: { allowed: false }
    end
```

---

## 4. Event-driven audit & notification

State-changing actions publish a domain event (`@rocketcrm/contracts`). The
audit service records an immutable log; the notification service may queue a
message. Publication is fire-and-forget relative to the user's response.

```mermaid
sequenceDiagram
    autonumber
    participant Identity
    participant Bus as Event Bus
    participant Audit
    participant Notification
    participant Redis as Redis (BullMQ)
    participant SMTP

    Identity->>Bus: publish identity.user.logged_in
    par Audit consumes
        Bus->>Audit: identity.user.logged_in
        Audit->>Audit: write immutable AuditLog + LoginLog
    and Notification consumes
        Bus->>Notification: (e.g. notification.notification.requested)
        Notification->>Notification: render template, persist Notification (PENDING)
        Notification->>Redis: enqueue delivery job
        Redis-->>Notification: job ready
        Notification->>SMTP: send
        alt delivery fails
            Notification->>Notification: log attempt, retry with backoff
            Note over Notification,Redis: after maxAttempts → DEAD_LETTER
        else delivered
            Notification->>Notification: status = SENT, write NotificationLog
        end
    end
```

> The event bus is an internal abstraction today (in-process publisher). The
> [deployment guide](./deployment.md) and the platform roadmap call for backing
> it with **Azure Service Bus** in production — see the integration notes there.
