# 03 — Guard Rollout Across All 22 Services

**Phase:** 1 · **Blueprint epics:** A4, A5, A8 · **Completion status:** ✅ Complete 2026-07-11

## Objective
Annotate every controller route in every service with `@RequirePermission`/`@Public`, closing the platform's #1 vulnerability: any valid JWT can currently invoke any business endpoint.

## Scope
- In: all 22 services; gateway route-table permission hints; customer-tenant scoping.
- Out: `apps/web` BFF (deprecated), new RBAC admin surfaces (doc 06).

## Functional Requirements
1. Every route in every service is decorated; the fail-closed default (doc 02) catches stragglers.
2. Approval/PII surfaces enforce beyond CRUD: e.g. `timesheet.approve` ≠ `timesheet.update`; `employee.read` for directory vs `employee.manage` for salary-adjacent fields.
3. Customer-portal scoping moves server-side: billing/help/project services enforce `customerTenantId` filtering from stamped headers, not BFF goodwill.
4. Ownership rules: timesheet authors edit their own DRAFT sheets without `timesheet.update`-on-others; same pattern for tasks/notes/profile.
5. **Search result trimming** (blueprint §2/§7): search-service filters results by the caller's module `read` permissions — a user without `employee.read` never sees employee hits in global search or the Cmd-K palette; enforced in the query layer, not the UI.

## Technical Design
Rollout waves (one PR each, deploy between waves):
- **Wave 1 (highest risk):** timesheet, sales, employee — approvals + PII.
- **Wave 2:** project, crm, task, wbs, help.
- **Wave 3:** talentory, search, assistant, knowledge-base, releases.
- **Wave 4 (platform-scoped):** billing, feature-flags, api-management, ops — these also need **platform-vs-tenant** guard variants (admin-only keys like `billing.plan.update` must not be grantable to ordinary tenant roles; enforce via role seed conventions + `isSystem`).
- **Wave 5 (foundation):** tenant, notification, audit, authorization, identity — mostly already header-trusting internal routes; annotate + `@Public` the auth endpoints.
Per wave: annotate → add 403 contract specs → seed test roles → verify portal/admin/customer flows unchanged for the seeded admin role.
Gateway: extend `apps/gateway/src/proxy/routes.ts` entries with an optional `permission` hint for coarse fast-fail (403 before proxying obvious denials); services remain the authority.

## Database Changes
None (seed: add per-wave test roles, e.g. `qa-crm-agent`, `qa-timesheet-approver`).

## API Endpoints
No new endpoints; every existing endpoint's authorization behavior changes (documented per wave in the PR).

## Frontend Changes
None expected — frontends already gate optimistically. Fix any surface that breaks for the full-access role (that's a bug in key mapping from doc 01, fix there).

## Backend Changes
~22 controllers' worth of decorators + owner-resolvers where needed + customer-scoping predicates in billing/help/project services.

## Validation Rules
CI check (extend doc 01's script): every `@RequirePermission` key exists in the seed catalog; every controller file imports the guard module.

## Edge Cases
Internal service-to-service calls (search indexer, audit ingestion via events) must not require user grants — they authenticate via the internal-auth header (doc 05); until doc 05 lands, mark them `@Internal()` (header-checked, gateway-blocked route prefix). Health endpoints stay `@Public`. Assistant tool-calls execute with the *requesting user's* grants, never a service identity.

## Testing Checklist
- [x] Per service: `authz-coverage.spec.ts` sweep proves every routed method carries an authz annotation (the doc 02 guard fails closed at runtime on stragglers); wave-1 403 contract spec exercises grant/deny/approve-vs-update over HTTP (`timesheets.authz.spec.ts`)
- [x] Ownership specs (`packages/authz` guard specs cover owner-allow/non-owner-deny/fallback-permission; approve requires `timesheet.approve` proven in `timesheets.authz.spec.ts`)
- [x] Customer-portal spec: cross-`customerTenantId` billing read → 404 (`customer-scope.spec.ts`); help/project verified already tenant-scoped by the stamped header
- [x] Full-access seeded role: `*` wildcard satisfies every guard (matcher specs); all portals/apps build green — runtime smoke lands with the Playwright suite (doc 11)
- [x] `nx test` green across all 22 services (29 projects, incl. new authz/scoping/trimming specs)

## As-built notes (2026-07-11)
- Every controller route in all 22 services is annotated; health controllers are `@Public()` class-level. Single-resource modules use the catalog's two-part keys (`timesheet.approve`), resource-rich modules three-part (`crm.lead.update`).
- **`@Internal()`** (new in `@rocketcrm/authz`): service-to-service routes — audit ingestion (`POST /audit/logs|login-logs|events`), notification `send`/`ingest`, flag `evaluate`, authorization grant-resolution endpoints, and the three marketing-BFF direct reads/writes (billing plans list, KB articles list, CRM lead create). Header-checked against `INTERNAL_AUTH_SECRET` when set (doc 05 wires it everywhere + NetworkPolicies); unset = pass-through, unchanged from today.
- Self-scoped identity/notification routes use `@RequireOwnershipOr('identity.user.manage' | 'notification.message.manage', selfResolver)` — the caller always owns their own account/notifications; the fallback key is the admin escape hatch. Authorization-service user-grant endpoints combine `@Internal()` + ownership (`userParamResolver`/`bodyUserResolver`) so BFF login self-reads keep working.
- **A5 customer scoping**: new `billing.portal.read` key (granted to `member`); billing invoice/payment/subscription reads take `@RequireAnyPermission([module read, 'billing.portal.read'])` and the service pins portal-only callers to their stamped tenant (`resolveCustomerScope`), 404-ing cross-tenant records. Record-level timesheet DRAFT self-edit remains service-logic (record ownership needs a DB read; revisit with the workflow engine).
- **Search trimming**: `TYPE_READ_KEYS` map in search-service filters hits to entity types the caller may read (`visibleTypes`); forbidden explicit `type=` requests return empty (no existence leak). Grants reach services via the guard-populated `@AuthzGrants()` param decorator.
- **Gateway**: route table gained `permission` fast-fail hints (enforced only when tokens carry full permission claims — services stay the authority).
- **CI**: `check:permissions` now also scans all service decorators + gateway hints (140 keys validated against the 181-key catalog). New catalog keys: `platform.rbac.manage`, `platform.tenant.update/delete`, `identity.user.manage`, `notification.message.manage`, `notification.template.manage`, `billing.portal.read`; QA roles `qa-timesheet-approver`, `qa-crm-agent`; `member` gained `settings.tenant.read` + `billing.portal.read`.
- Compose `common-env` now provides `AUTHORIZATION_SERVICE_URL`/`AUDIT_SERVICE_URL`/`INTERNAL_AUTH_SECRET` to every service (K8s configmap already did); root `.env` covers local runs.

## Acceptance Criteria
A direct gateway call with a valid JWT lacking grants receives 403 on **every** business mutation (spot-audited with a scripted sweep across all routes); the audit service records the denials; all portals work unchanged for appropriately-roled users.

## Dependencies
Docs 01, 02.
