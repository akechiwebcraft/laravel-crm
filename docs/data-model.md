# AKechi CRM — Data Model

Each service owns a **private PostgreSQL database** (database-per-service); no
service reads another's tables. The diagrams below are derived from the Prisma
schemas in `services/<service>/prisma/schema.prisma`. UUIDs are the primary keys
throughout; only the columns relevant to relationships and identity are shown.

> Cross-service identifiers (`tenantId`, `userId`) appear in many tables but are
> **not** foreign keys — they reference rows owned by other services and are
> resolved via API/events, preserving service autonomy.

---

## Identity Service (`identity` db)

```mermaid
erDiagram
    User ||--o| UserProfile : has
    User ||--o{ RefreshToken : owns
    User ||--o{ UserSession : opens
    User ||--o{ LoginHistory : records
    User ||--o{ PasswordReset : requests
    User ||--o{ EmailVerification : requests
    User ||--o{ ApiToken : issues
    UserSession ||--o{ RefreshToken : groups

    User {
        uuid id PK
        uuid tenantId
        string email "unique per tenant"
        string passwordHash "argon2"
        enum status "PENDING|ACTIVE|SUSPENDED|DEACTIVATED"
        bool mfaEnabled
        string mfaSecret "TOTP, nullable"
        int failedLoginAttempts
        datetime lockedUntil
        datetime deletedAt "soft delete"
    }
    UserProfile {
        uuid id PK
        uuid userId FK "unique"
        string displayName
        string locale
        string timezone
    }
    RefreshToken {
        uuid id PK
        uuid userId FK
        uuid sessionId FK
        uuid familyId "rotation chain"
        string tokenHash "sha256, unique"
        datetime expiresAt
        datetime revokedAt
    }
    UserSession {
        uuid id PK
        uuid userId FK
        string ip
        string userAgent
        datetime expiresAt
        datetime revokedAt
    }
    LoginHistory {
        uuid id PK
        uuid userId FK
        uuid tenantId
        bool success
        string reason
    }
    PasswordReset {
        uuid id PK
        uuid userId FK
        string tokenHash "unique"
        datetime usedAt
    }
    EmailVerification {
        uuid id PK
        uuid userId FK
        string tokenHash "unique"
        datetime verifiedAt
    }
    ApiToken {
        uuid id PK
        uuid userId FK
        uuid tenantId
        string prefix "unique"
        string tokenHash "unique"
        string_array scopes
        datetime revokedAt
    }
```

---

## Tenant Service (`tenant` db)

```mermaid
erDiagram
    Tenant ||--o{ TenantDomain : has
    Tenant ||--o| TenantSettings : has
    Tenant ||--o| TenantBranding : has
    Tenant ||--o| TenantSubscription : has
    Tenant ||--o{ TenantFeature : toggles

    Tenant {
        uuid id PK
        string name
        string slug "unique, for resolution"
        enum status "TRIAL|ACTIVE|SUSPENDED|CANCELLED"
        datetime deletedAt "soft delete"
    }
    TenantDomain {
        uuid id PK
        uuid tenantId FK
        string domain "unique"
        bool isPrimary
        datetime verifiedAt
    }
    TenantSettings {
        uuid id PK
        uuid tenantId FK "unique"
        string locale
        string timezone
        string currency
        json custom
    }
    TenantBranding {
        uuid id PK
        uuid tenantId FK "unique"
        string logoUrl
        string primaryColor
        string emailFromEmail
    }
    TenantFeature {
        uuid id PK
        uuid tenantId FK
        string key "unique per tenant"
        bool enabled
        json config
    }
    TenantSubscription {
        uuid id PK
        uuid tenantId FK "unique"
        enum plan "FREE|STARTER|PRO|ENTERPRISE"
        enum status "TRIALING|ACTIVE|PAST_DUE|CANCELLED"
        int seats
        int storageQuotaMb
    }
```

---

## Authorization Service (`authorization` db)

The permission catalog is **global**; roles and assignments are **per-tenant**.
Permission keys follow `<module>.<resource>.<action>` and support wildcards
(`crm.lead.*`, `crm.*`, `*`) expanded by the engine at check time.

```mermaid
erDiagram
    PermissionGroup ||--o{ Permission : groups
    Role ||--o{ RolePermission : grants
    Permission ||--o{ RolePermission : grantedBy
    Role ||--o{ UserRole : assignedVia

    PermissionGroup {
        uuid id PK
        string key "unique"
        string name
        int sortOrder
    }
    Permission {
        uuid id PK
        string key "unique, module.resource.action"
        string module
        string resource
        string action
        bool isSystem
        uuid groupId FK
    }
    Role {
        uuid id PK
        uuid tenantId
        string slug "unique per tenant"
        string name
        bool isSystem
        datetime deletedAt
    }
    RolePermission {
        uuid id PK
        uuid roleId FK
        uuid permissionId FK
    }
    UserRole {
        uuid id PK
        uuid tenantId
        uuid userId
        uuid roleId FK
        enum scopeType "GLOBAL|BRANCH|DEPARTMENT|RECORD|FIELD"
        string scopeId
        uuid assignedBy
    }
```

---

## Audit Service (`audit` db)

Append-only and immutable: the service exposes **no** update/delete on logs (in
production, DB grants should also revoke UPDATE/DELETE on these tables).

```mermaid
erDiagram
    AuditLog ||--o{ AuditChange : diffs

    AuditLog {
        uuid id PK
        uuid tenantId
        uuid userId
        string module
        string entity
        string entityId
        enum action "CREATE|UPDATE|DELETE|LOGIN|..."
        json beforeValue
        json afterValue
        string correlationId
        datetime createdAt
    }
    AuditChange {
        uuid id PK
        uuid auditLogId FK
        string field
        json before
        json after
    }
    LoginLog {
        uuid id PK
        uuid tenantId "nullable"
        uuid userId "nullable"
        string email
        enum action "LOGIN|LOGOUT"
        bool success
        string reason
    }
```

---

## Notification Service (`notification` db)

```mermaid
erDiagram
    Notification ||--o{ NotificationLog : attempts

    NotificationTemplate {
        uuid id PK
        string key "unique per channel+locale"
        enum channel "EMAIL|IN_APP"
        string locale
        string subject
        string body "supports {{vars}}"
    }
    Notification {
        uuid id PK
        uuid tenantId
        uuid userId
        enum channel "EMAIL|IN_APP"
        string to "resolved recipient"
        string templateKey
        enum status "PENDING|SENT|FAILED|DEAD_LETTER"
        int attempts
        int maxAttempts
        datetime sentAt
        datetime readAt
    }
    NotificationLog {
        uuid id PK
        uuid notificationId FK
        enum status "QUEUED|SENT|RETRYING|FAILED|DEAD_LETTER"
        int attempt
        string provider
        string error
    }
```
