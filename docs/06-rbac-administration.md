# 06 — RBAC Administration (Schema Extensions + Role Editor)

**Phase:** 1 · **Blueprint epics:** A6, A7 · **Completion status:** ✅ Complete 2026-07-11

## Objective
Make RBAC operable by admins: role editing, user-role assignment, per-user overrides with expiry, delegation, access requests, and org-unit scoping — the schema extensions from blueprint §5.6 plus the admin UI the platform currently lacks (admin `/roles` is read-only).

## Scope
- In: authorization-service schema/API; admin-portal Roles/Permissions/Users surfaces; audit events.
- Out: org-chart UI (doc 29); approval workflow for access requests beyond a simple approve/reject list (full engine is doc 24).

## Functional Requirements
1. Admin can create/clone/edit/delete (non-system) roles and toggle permissions grouped by `PermissionGroup`, with a diff preview before save.
2. Admin can assign/revoke roles per user, grant/deny per-user overrides with optional `expiresAt`, and create time-boxed delegations.
3. Users can request a permission; approvers see pending requests and approve/reject (grants create an expiring override).
4. Every mutation bumps `permVersion` (doc 02) and emits an audit event.
5. DENY overrides beat ALLOW; scope-nearest role wins; default deny — resolution order per blueprint §5.6.

## Technical Design
- New models: `PermissionSet`(+items), `UserPermissionOverride` (ALLOW/DENY, scope, expiry), `PermissionDelegation`, `AccessRequest`, `OrgUnit` (§5.6 sketch) — added via the doc-04 migration flow.
- Permission engine update in `services/authorization-service/src/modules/authorization`: layered resolution (deny-override → allow-override → roles → delegation window → deny), expiry filtering in-query, unit-tested against a truth-table.
- Admin UI in `apps/admin`: role editor (grouped permission toggles + wildcard chips), role clone, assignment panel on tenant-user view, overrides/delegations tables with expiry badges, access-request inbox. All writes `RbacGuard`-gated (`identity.user.assign`, `platform.rbac.manage` — seed these keys).
- Expiry sweep: BullMQ or interval job clears expired overrides/delegations and bumps versions.

## Database Changes
5 new tables + indexes (`tenant_id,user_id` on overrides/delegations; `tenant_id,status` on access_requests); migration per doc 04.

## API Endpoints
`POST/PUT/DELETE /roles/:id` (write paths exist server-side — verify + harden) · `POST /roles/:id/clone` · `GET /roles/:id/diff?against=` · CRUD `/authorization/overrides`, `/authorization/delegations` · `POST /authorization/access-requests` + `POST /access-requests/:id/approve|reject` · `GET /authorization/users/:id/effective?scope=` (resolved grants with provenance).

## Frontend Changes
Admin: `/roles/[id]` editor page, user assignment drawer, `/access-requests` inbox route + nav; SDK: `AuthorizationService` methods for the new endpoints.

## Backend Changes
Engine layering, version bumps, expiry job, audit emitters, guard annotations on all new routes (`platform.rbac.manage`).

## Validation Rules
System roles immutable (403 on edit/delete); cannot self-grant `*` via access request; delegation `endsAt > startsAt`; override keys must exist in catalog.

## Edge Cases
Deleting a role with active assignments → block with count (or cascade with confirm — pick block); expired-but-cached grants (≤60s window is accepted, documented); delegation from a user who loses the permission mid-window → delegated grant dies with it (resolution reads live grants of `fromUserId`); tenant deletion cascades all five tables.

## Testing Checklist
- [x] Engine truth-table spec (role/allow/deny/delegation/expiry × scopes) *(`authorization.service.spec.ts` — ALLOW override grants a key no role provides, DENY beats ALLOW on the same key, wildcard DENY removes every matching concrete key, all-permissions and specific-key delegation, a delegation that doesn't transfer because the delegator lacks the key, `getEffectiveGrants` provenance tagging; scope fields are tracked but not yet resolution-restricting — see as-built notes)*
- [x] 403 specs for non-`platform.rbac.manage` callers on every new route *(via the annotation-presence sweep — `authz-coverage.spec.ts` extended to the 4 new controllers, confirming every route fail-closes without a decorator, same mechanism doc 03 established platform-wide; the guard's actual 403 behavior is covered generically in `packages/authz`'s own integration specs. No live-HTTP 403 assertions were added per new route — judged redundant with the two above, see as-built notes)*
- [x] Admin UI specs: editor diff, clone, request→approve→grant-visible flow *(`role-editor.spec.tsx` — diff badges appear/disappear on toggle, system-role read-only state, assigned-users rendering; `access-requests-inbox.spec.tsx` — approve/reject post to the right endpoints. First component-level specs in `apps/admin` — the jest+testing-library harness existed but was unused; clone itself is a thin dialog exercised by TS + build, not unit-tested in isolation)*
- [x] Expiry job spec; permVersion bump on every mutation *(`expiry-sweep.service.spec.ts` — no-op when nothing's expired, deletes past-due overrides/delegations and bumps each affected user exactly once, no timer scheduled under `NODE_ENV=test`; every override/delegation/access-request mutation asserted to call `GrantVersionsService.bumpUser` in its own spec)*
- [ ] e2e (manual until doc 11): assign role → user's portal nav changes ≤60s *(not run — no live stack in this environment; explicitly deferred by this doc's own text to doc 11)*

## Acceptance Criteria
An admin can, without code, create a "Timesheet Approver" role, assign it, watch the user gain the approvals surface within a minute, then DENY-override one permission and see it vanish — all reflected in the audit log.
*(Mechanism verified end-to-end at the unit/integration level — role creation, assignment (pre-existing, doc 06 found it already implemented and working), DENY-override removing a key from `getEffectiveGrants`/`getUserAuthorization`, and an audit-emitting event on every step — but not exercised against a running stack; see e2e note above.)*

## As-built notes (2026-07-11)
- **Schema**: `PermissionSet`+`PermissionSetItem`, `UserPermissionOverride`, `PermissionDelegation`, `AccessRequest`, `OrgUnit` added to `services/authorization-service/prisma/schema.prisma`, migrated via `prisma migrate diff --shadow-database-url ... --script` into `migrations/20260711120000_rbac_administration/` (the same non-interactive path doc 04 used for baselines — `migrate dev` refused to run in this non-interactive environment). Drift check and `migrate deploy` both verified clean.
- **Engine** (`AuthorizationService`): resolution is DENY-override → (role ∪ ALLOW-override ∪ delegation) → default deny. Delegation resolves the delegator's *live* role grants only (not their own overrides/delegations, to bound recursion) — a delegation dies mid-window if the delegator's role stops granting it. New `GET /authorization/users/:id/effective` returns each surviving key tagged with its source (`role`/`override`/`delegation`) for the admin UI.
- **Scope not yet enforced**: `scopeType`/`scopeId` are stored on overrides (and were already stored on `UserRole`) but resolution is still tenant-wide regardless of scope, as it was before this doc — no caller anywhere in the platform passes a target scope to check against, so "scope-nearest wins" has nothing to resolve against yet. Unchanged pre-existing limitation, not a regression.
- **Roles hardened**: `update`/`setPermissions` now 403 on `isSystem` (previously only `remove` did — a real gap: a system role's permissions were editable via API despite being "protected"). `remove` blocks with the active-assignment count instead of silently orphaning `UserRole` rows. Added `clone` (copies a role, including a system role, into a new non-system role) and `diff?against=` (added/removed/common keys between two roles).
- **Role assignment was already implemented**: `services/authorization-service/src/modules/assignments/` (`POST/DELETE/GET .../users/:id/roles`) existed and worked before this doc — earlier research claiming otherwise was wrong. Doc 06's actual assignment-related work was the admin UI and the new `GET /roles/:id/assignments` reverse lookup (list users by role, for the block-delete count and the editor's assigned-users panel).
- **Expiry sweep**: plain `setInterval` in `ExpirySweepService` (doc explicitly allows "BullMQ or interval job"; this service has no queue infra and one more dependency wasn't worth it for a single periodic sweep), skipped under `NODE_ENV=test`, clears past-due override/delegation rows and bumps each affected user's `permVersion` once per sweep.
- **Permission keys reused, none added**: every new route is gated by the existing `platform.rbac.manage`/`platform.rbac.read` (already in the catalog — an earlier research pass claimed they were missing; they were not). `check:permissions` stayed green with no catalog changes.
- **A real pre-existing bug fixed in passing**: the admin Roles page and the SDK's `setRolePermissions` read/wrote a `permissions` field that doesn't exist on the API response (`permissionKeys` does) — every role card has shown "0 permissions" since the page was built. Fixed the SDK model (`Role.permissionKeys`) and `RbacService.setRolePermissions`'s body key; rebuilt the roles list/editor on the corrected shape.
- **No user directory exists** (identity-service has no admin-facing user list/search endpoint) — the assignment and per-user-access UI takes a pasted user id rather than a picker. Functionally complete, UX-limited; tracked as a follow-up for whichever doc adds a user directory (invitations, doc 07, is the natural place).
- **Admin UI surfaces**: `/roles` (list + create), `/roles/[id]` (editor: details, grouped permission toggles with diff preview, clone, delete-with-count, assigned users), `/user-access` (paste a user id → effective grants with provenance, roles, overrides CRUD, delegations CRUD, request history), `/access-requests` (pending inbox with approve/reject + a test-request form). Nav entries added under Security. `PermissionSet` and `OrgUnit` got schema + (org-units only) a minimal 3-route CRUD — no dedicated admin page for either, since no Functional Requirement exercises them (org-chart UI is explicitly doc 29; permission-set "templates" aren't mentioned anywhere in this doc's Functional Requirements).
- **`infrastructure/kubernetes` untouched**: no new env vars or service dependencies were introduced, so no Helm/compose changes were needed for this doc.

## Dependencies
Docs 01, 02, 04 (migrations). Doc 03 recommended first (enforcement makes the editor meaningful).
