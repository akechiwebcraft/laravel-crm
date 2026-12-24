# 02 — Authorization Guard Package (`@rocketcrm/authz`)

**Phase:** 1 · **Blueprint epics:** A2, A3 · **Completion status:** ✅ Complete 2026-07-10

## Objective
Build the shared NestJS enforcement layer so every service can deny-by-default: `PermissionsGuard`, decorators, grant resolution with caching, and revocation propagation.

## Scope
- In: new `packages/authz`; identity-service JWT claim additions; authorization-service grant/version endpoints + events.
- Out: annotating business-service controllers (doc 03).

## Functional Requirements
1. `@RequirePermission('crm.lead.update')` / `@RequireAnyPermission([...])` on any controller route → 403 envelope when the caller lacks the grant.
2. `@Public()` marks unauthenticated routes explicitly; a route with neither decorator **fails closed** (403) — no silent open endpoints.
3. Ownership escape hatch: `@RequireOwnershipOr('timesheet.approve')` lets a record owner act on their own record while others need the permission (services supply an owner-resolver callback).
4. Role/permission changes take effect without re-login within ≤60s.

## Technical Design
- **Resolution order:** (1) permission keys embedded in JWT claims if present; (2) else `GET /authorization/users/:id` with per-instance LRU cache (60s TTL, keyed `tenantId:userId:permVersion`).
- **Invalidation:** authorization-service maintains a per-tenant/user `permVersion`; publishes `authz.grants.changed` (contract event in `@rocketcrm/contracts`); identity embeds `permVersion` in newly minted access tokens; guard compares token `permVersion` vs cached and re-fetches on mismatch. Gateway forwards it as `x-perm-version`.
- **Tenant assertion:** guard verifies route-level tenant context equals stamped `x-tenant-id`; mismatch → 403 + audit event.
- **Decision audit:** denials always emit an audit event; grants sampled (config `AUTHZ_AUDIT_SAMPLE_RATE`).
- Package layout mirrors `@rocketcrm/common` (Nx lib, jest, zod-validated config fragment in `@rocketcrm/config`).

## Database Changes
authorization db: `grant_versions` table (`tenant_id`, `user_id` nullable for tenant-wide bumps, `version`, `updated_at`) — via the migration flow if doc 04 has landed, else seed-compatible `db push` locally with a note to backfill the migration in doc 04.

## API Endpoints
- `POST /authorization/check-many` — batch check `{ userId, keys[] }` (guard warm-up).
- `GET /authorization/users/:id/version` — cheap version probe.
- Existing `GET /authorization/users/:id` gains `permVersion` in the payload.

## Frontend Changes
None (BFF already snapshots grants; doc 08 will consume `permVersion` for session refresh).

## Backend Changes
New package `packages/authz` (guard, decorators, resolver, cache, audit emitter, module) · identity-service: `permVersion` claim in access tokens · authorization-service: version bump on role/assignment/override mutations + event publish.

## Validation Rules
Config schema rejects missing `AUTHORIZATION_SERVICE_URL` at boot for any service importing the guard; sample rate ∈ [0,1].

## Edge Cases
Authorization-service unreachable → **fail closed** (503 envelope, never allow); cache poisoning across tenants prevented by tenant-scoped cache keys; wildcard grants must satisfy `check-many` identically to single checks; clock-skew-safe TTL.

## Testing Checklist
- [x] Guard specs: allow, deny, `@Public`, undecorated-route fail-closed, ownership path, tenant mismatch, authz-service down → 503 (`packages/authz/src/permissions.guard.spec.ts`)
- [x] Resolver specs: claims path, fallback path, LRU expiry, version-bump refetch (`grants.resolver.spec.ts`, `grants-cache.spec.ts`)
- [x] Contract spec: `authz.grants.changed` shape in `@rocketcrm/contracts` (`authz.integration.spec.ts`)
- [x] Integration: identity token contains `permVersion` (`token.service.spec.ts`); bump propagates immediately via cache-key change, ≤60s worst case via TTL (`authz.integration.spec.ts`)

## As-built notes (2026-07-10)
- **Grant version model:** `grant_versions` sums a per-user row (role assigned/unassigned) and a tenant-wide row (role permissions changed/deleted); a user's effective `permVersion` is the sum, so either bump invalidates caches. Created via local `db push` — **backfill into the doc 04 migration baseline**.
- **Resolution:** the guard prefers `permissions` claims in the (gateway-verified) Bearer token when identity ever embeds full keys; today identity embeds only `permVersion`, so the workhorse is the LRU keyed `tenantId:userId:permVersion` (TTL `AUTHZ_CACHE_TTL_MS`, default 60s) with a live fetch of `GET /api/v1/authorization/users/:id` on miss. Gateway strips + re-stamps `x-perm-version` from the claim.
- **Fail behavior:** token minting fails open on the permVersion lookup (claim omitted → guard falls back to live fetch); the guard itself fails closed — authorizer down = 503 `AUTHZ_UNAVAILABLE`, undecorated route = 403 `unannotated_route`.
- New events: `authorization.grants.changed`, `authorization.access.denied`, `authorization.access.granted`; decision audits POST to `AUDIT_SERVICE_URL /audit/events` fire-and-forget (denials always, allows sampled by `AUTHZ_AUDIT_SAMPLE_RATE`, default 0.01) and log locally when no sink is configured.
- Ownership escape hatch is `@RequireOwnershipOr(permission, resolver)` with a service-supplied `(request) => ownerUserId` callback (metadata-based, per-route).
- Config fragment `authzEnvSchema` lives in `@rocketcrm/config`; `AuthzModule.forRoot()` throws at boot when `AUTHORIZATION_SERVICE_URL` is absent (override or `grantsClient` injection for tests).

## Acceptance Criteria
A demo service route annotated with `@RequirePermission` returns 200 for a granted user, 403 for a non-granted user, and flips within 60s of a role change — proven by an integration spec. Package published in the Nx graph with 100% of its public API spec-covered.

## Dependencies
Doc 01 (unified keys are the guard's vocabulary).
