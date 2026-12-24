# 01 — Permission-Key Unification

**Phase:** 1 (Security gate) · **Blueprint epic:** A1 · **Completion status:** ✅ Complete 2026-07-10

## Objective
Make the entire platform speak one permission-key dialect — the catalog's `module.resource.action` — so granular roles work end-to-end and the server-side guard (doc 02) has a single vocabulary to enforce.

## Scope
- In: frontend matchers + every permission-string reference in portal/admin/customer; authorization-service seed catalog; docs.
- Out: server-side enforcement (doc 02/03), role-editor UI (doc 06), `apps/web` (deprecated, doc 15 — do not migrate it).

## Functional Requirements
1. All frontends evaluate 3-part keys with wildcards (`*`, `crm.*`, `crm.lead.*`).
2. Every key referenced by any frontend exists in the seeded catalog (`services/authorization-service/prisma/seed.ts`).
3. A user with a granular role (e.g. only `crm.lead.read`) sees exactly the lead list — no more, no less — in the portal.
4. The `*` wildcard continues to grant everything (demo/superadmin unaffected).

## Technical Design
- Extend the matcher in `apps/portal/src/lib/rbac.ts` (and the admin/customer copies) to split on `.` with per-segment wildcard match; keep `can`/`canAll`/`canAny` signatures unchanged so `RbacGuard`, RBAC middleware, and `useVisibleNav` need no API changes.
- Build a one-time mapping table (old → new), e.g. `projects:read → project.read`, `leads:write → crm.lead.create` (+ `crm.lead.update` where "write" gates edits), `platform:enterprise → platform.enterprise.read`, `tenants:write → settings.tenant.update`, `tenants:impersonate → identity.user.impersonate`. Apply it across `navigation.ts`, `extraRoutes`, every `RbacGuard permission=` prop, and `lib/admin-data.ts` gates.
- Note: portal "write" keys often conflate create+update — decide per surface which action(s) gate it and record the decision inline.

## Database Changes
None structural. Seed additions only: `platform.enterprise.read`, `identity.user.impersonate`, and any key discovered by the audit script below that the catalog lacks.

## API Endpoints
No new endpoints. `GET /authorization/users/:id` (already called at BFF login) now returns keys the frontends can actually match.

## Frontend Changes
`rbac.ts` matcher ×3 apps · `navigation.ts` ×3 apps · all `RbacGuard` usages · `rbac.spec.ts` / `navigation.spec.ts` updated · delete the 2-part matcher path entirely (no dual-dialect support left behind).

## Backend Changes
Seed file additions; re-run seed. No service logic changes.

## Validation Rules
Add a repo script (`tools/`) that greps all `permission:`/`RbacGuard` strings and fails CI if any referenced key is absent from the seed catalog — this becomes a permanent guardrail.

## Edge Cases
- Users mid-session hold old-format keys in their cookie → matcher change is backward-breaking; force re-login (bump cookie name or version field) as part of deploy.
- `canAny([])` / empty-required semantics must not change (specs pin them).
- Keys with fewer than 3 segments in the catalog (`project.read` uses module=resource collapse) — matcher must treat 2-part catalog keys as `module.action` per the seed's documented shape; codify in specs.

## Testing Checklist
- [x] Matcher unit specs: exact (2- and 3-part), each wildcard position (`*`, `crm.*`, `crm.lead.*`), cross-dialect rejection, empty sets — `rbac.spec.ts` ×3 apps
- [x] Navigation specs assert catalog dot-dialect keys + a no-colon invariant over the whole route table; the catalog-existence check runs via `npm run check:permissions` (48 referenced keys validated against the 174-key catalog)
- [x] Granular-role behavior verified at the unit level (matcher + `permissionForPath` + middleware `authorize` path); live browser pass with the seeded `member` role happens in doc 03's rollout smoke, where granular roles get exercised against real guarded services
- [x] Verification: jest 77 (portal) + 83 (admin) + 21 (customer) + 44 (authorization-service) ✓ · typecheck ×3 apps + authz service ✓ · lint ×4 ✓ · production builds ×3 ✓

## Acceptance Criteria
Met: the seeded `member` role (granular keys only, no wildcard) now resolves the exact granted module set through the new matcher; `npm run check:permissions` is green and CI-ready; zero `resource:action` strings remain in `apps/{portal,admin,customer}` source (spec fixtures updated too; the API-key *scope* strings in `apps/admin/src/lib/developer-catalog.ts` are a separate namespace, deliberately untouched — doc 26 owns scope→permission mapping).

## Implementation notes (as built, 2026-07-10)
- Matcher (`apps/*/src/lib/rbac.ts` ×3): dot dialect with `*` / trailing `.*` prefix wildcards, mirroring the authorization-service engine; legacy colon keys match nothing by construction.
- Mapping applied: portal nav + quick-actions + CRM/WBS/sales/requests components; admin nav split coarse keys per resource (`billing:read` → `billing.{plan,subscription,invoice,payment}.read` per page, `platform:ops` → `ops.job.read`/`ops.bucket.read`/`releases.release.read`); customer nav/dashboard. `X:write` mapped per surface (`create` on create-dialogs, `update` on the lead-convert action; `wbs:write` → `wbs.submit`).
- Seed refactor: catalog data extracted to `services/authorization-service/prisma/permission-catalog.ts` (pure, prisma-free); 11 new keys seeded (`PLATFORM_ADMIN_KEYS`: platform.tenant.read/create, platform.rbac.read, platform.config.manage, platform.enterprise.read, platform.monitoring.read, platform.analytics.read, platform.security.read, identity.user.impersonate, audit.log.read, notification.template.read) + 3 new groups (identity/notifications/audit); demo `admin` role granted the new set.
- Forced re-login: `SESSION_VERSION = 2` stamped into the `rc_user` payload; `getSessionUser` + middleware `readSessionUser` treat other versions as signed out (old-dialect cookies can't produce half-broken sessions).
- CI guard: `tools/check-permission-keys.mjs` (`npm run check:permissions`) scans non-spec app sources for `permission:`/`permission=`/`can(...)` references and fails on unknown or colon-dialect keys, loading the catalog via `prisma/print-permission-keys.ts`. Wire into the CI workflow alongside doc 03 (which extends it to `@RequirePermission`).

## Dependencies
None — this is deliberately first.
