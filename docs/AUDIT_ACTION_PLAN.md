# AKechi CRM — Audit Action Plan

Source: `docs/RocketCRM-Enterprise-Audit-2026-07-07.docx` (enterprise production-readiness audit, 2026-07-07).
Blueprint: [Enterprise_Blueprint.md](./Enterprise_Blueprint.md) (2026-07-10) is the full enterprise transformation blueprint — completion matrix, RBAC matrix, missing tables/APIs/components/workflows, roadmap, and the per-epic TODO checklist. It adds one new P0-adjacent finding: the permission-key dialect mismatch (authorization-service catalog uses `module.resource.action`; frontends check `resource:action`; only `*` bridges them).
**Execution has moved to [MASTER_PROGRESS.md](./MASTER_PROGRESS.md) + the sequential implementation docs `01-*.md`…`29-*.md`** — this file remains as the historical tracker for the 2026-07-07 audit items (which map into those docs).
Status legend: ✅ done · 🔄 in progress · ⬜ pending.

---

## Phase 0 — Quick wins (≤ 1 week, executable now)

| # | Task | Area | Effort | Status |
|---|------|------|--------|--------|
| 0.1 | Fix `DataTable` `role="button"` on `<tr>` (breaks table semantics for screen readers) — keep keyboard activation, drop the role override | packages/ui | S | ✅ 2026-07-07 |
| 0.2 | Add CSRF defense-in-depth: reject cross-site mutating requests (`Sec-Fetch-Site`/`Origin` check) in the BFF catch-all proxy of portal, admin, customer, web | apps/* BFF | S | ✅ 2026-07-07 |
| 0.3 | Fail fast in production when JWT secrets are dev defaults (`change-me`/`dev-` values) — applied to gateway + identity-service (the two JWT-secret holders; the `*_SESSION_SECRET` BFF vars turned out to be vestigial: referenced nowhere in app code) | apps/gateway, identity-service | S | ✅ 2026-07-07 |
| 0.4 | Enable Postgres Flexible Server backups: 35-day retention + geo-redundant backup in Terraform | infrastructure/terraform | S | ✅ 2026-07-07 |
| 0.5 | Delete dead portal components left by the Projectile reskin (verified unused before removal) | apps/portal | S | ✅ 2026-07-07 |
| 0.6 | Standardize sales forecast/revenue charts on the UI `ChartContainer` (drop div bars) | apps/portal | S | ⬜ |
| 0.7 | Add primary CTAs to key empty states (projects, CRM lists, tickets) | apps/portal | S | ⬜ |
| 0.8 | Page-size selector + total-count summary on paginated lists | apps/portal, apps/admin | M | ⬜ |
| 0.9 | Wire `/actions` to real pending approvals (timesheets + deals + WBS + project requests) — best quick UX win | apps/portal | M | ⬜ |
| 0.10 | Adopt the existing `VirtualList` in notifications, audit logs, employee list | apps/portal, apps/admin | S | ⬜ |

## Phase 1 — P0 blockers (before ANY production exposure)

| # | Task | Area | Effort | Status |
|---|------|------|--------|--------|
| 1.1 | **Server-side authorization**: shared Nest guard package (`@rocketcrm/common` or new `@rocketcrm/authz`) resolving permissions (JWT claims or authorization-service call w/ cache) + `@RequirePermission()` decorators; roll out to all 22 services starting with timesheet, sales, employee | services/* | L | ⬜ |
| 1.2 | **Prisma migrations**: replace boot-time `prisma db push --accept-data-loss` with committed migrations run as a deploy job | services/*, compose, k8s | M | ⬜ |
| 1.3 | **NetworkPolicies** (or mTLS): restrict service ingress to the gateway so stamped identity headers can't be forged by direct pod access | infrastructure/kubernetes | M | ⬜ |

## Phase 2 — Short term (1–2 months)

| # | Task | Area | Effort | Status |
|---|------|------|--------|--------|
| 2.1 | Observability stack: pino structured logging + OpenTelemetry traces + `/metrics`; wire admin Monitoring/App-Insights stubs to real telemetry (App Insights already in Terraform) | services/*, apps/admin | L | ⬜ |
| 2.2 | Password-reset UI (service support exists) + user invitation/onboarding flow | apps/portal, apps/customer, identity-service | M | ⬜ |
| 2.3 | Drag-and-drop accessibility: dnd-kit (or move-via-menu fallback) for sales pipeline, task kanban, sticky notes — fixes WCAG 2.1.1 + touch | apps/portal | M | ⬜ |
| 2.4 | Server-driven sort via URL params on paginated lists (or disable client header sort) | apps/portal, apps/admin, packages/ui | M | ⬜ |
| 2.5 | Deprecate `apps/web`; fold unique surfaces into `apps/admin` | apps/web, apps/admin | M | ⬜ |
| 2.6 | Deploy workflow: staging environment, post-deploy smoke tests, rollback runbook | .github/workflows, infra | M | ⬜ |
| 2.7 | Redis store for gateway rate limiting (in-memory fails behind replicas) | apps/gateway | S | ⬜ |
| 2.8 | Playwright smoke suite: login + one CRUD flow per portal, viewport matrix | apps/* | L | ⬜ |
| 2.9 | CSV export on all list pages | apps/portal, apps/admin | M | ⬜ |
| 2.10 | Unit tests for `@rocketcrm/sdk` and `@rocketcrm/ui` (currently zero spec files) | packages/* | M | ⬜ |

## Phase 3 — Medium term (3–6 months)

| # | Task | Area | Effort | Status |
|---|------|------|--------|--------|
| 3.1 | SSO: OIDC first, SAML next; then SCIM provisioning | identity-service | XL | ⬜ |
| 3.2 | Import framework: CSV mapping wizard for CRM/employees/projects | apps/portal, services | L | ⬜ |
| 3.3 | Bulk actions: DataTable selection model + bulk-action bar | packages/ui, apps/* | M | ⬜ |
| 3.4 | Saved views (persisted, shareable filter sets) | services, apps/portal | M | ⬜ |
| 3.5 | File-upload service: ops-service storage → attachment upload UI + rich content | ops-service, apps/* | L | ⬜ |
| 3.6 | Server-side notification preferences | notification-service, apps/portal | M | ⬜ |
| 3.7 | Report builder v1 (entity + columns + filters + export + schedule) | new service, apps/portal | XL | ⬜ |
| 3.8 | i18n runtime (next-intl) fed by the existing admin Localization module | apps/*, admin | L | ⬜ |
| 3.9 | Cursor pagination on hot lists (audit, notifications) | services, sdk | M | ⬜ |
| 3.10 | Session idle timeout + expiry warning; configurable password policy | identity-service, apps/* | M | ⬜ |

## Phase 4 — Long term (6–12 months)

| # | Task | Area | Effort | Status |
|---|------|------|--------|--------|
| 4.1 | Custom-fields platform: metadata service + dynamic form/table rendering (design early) | platform-wide | XL | ⬜ |
| 4.2 | Workflow/approval builder replacing hard-coded chains | new service, apps/* | XL | ⬜ |
| 4.3 | Webhooks + developer platform GA | api-management-service | L | ⬜ |
| 4.4 | Custom dashboards / widget framework | apps/portal | L | ⬜ |
| 4.5 | DR drills with published RPO/RTO; multi-region readiness | infra | L | ⬜ |
| 4.6 | Compliance program (SOC 2) — evidence flows through the existing audit service | org-wide | XL | ⬜ |
| 4.7 | Density option (comfortable/compact) + table preferences | packages/ui | M | ⬜ |
| 4.8 | Unified rich-text editor, @-mentions, favorites/pinning of records | packages/ui, services | L | ⬜ |

---

## Execution log

- **2026-07-07** — Phase 0 items 0.1–0.5 executed:
  - 0.1: removed `role="button"` from interactive `DataTable` rows (`packages/ui/src/components/patterns/data-table.tsx`), kept `tabIndex` + Enter/Space activation so rows stay keyboard-operable without destroying `<tr>` semantics.
  - 0.2: `forwardRequest` in all four BFF apps (`apps/{portal,admin,customer,web}/src/lib/gateway.ts`) now rejects mutating (non-GET/HEAD/OPTIONS) requests whose `Sec-Fetch-Site` is `cross-site` with a 403 `CSRF_REJECTED` envelope — defense-in-depth on top of `SameSite=Lax`.
  - 0.3: `.superRefine` on the gateway + identity env schemas rejects `change-me`/`dev-` JWT secrets when `NODE_ENV=production` (boot fails with a clear message). Discovered en route: the `*_SESSION_SECRET` vars in compose/k8s are vestigial — no app code reads them (BFF cookies carry upstream JWTs; nothing is signed locally). Candidate for config cleanup.
  - 0.4: Terraform Postgres Flexible Server: `backup_retention_days` (default 35) + `geo_redundant_backup_enabled` (default true), both as variables.
  - 0.5: deleted **24** verified-unused portal components left by the Projectile reskin (shell/footer, tablet-nav, global-search; shared/filter-bar; 8 projects/* panels incl. project-card/grid/cards/table/overview/comments/members; employee-profile-header; engagement-panel; 9 timesheet/* legacy views; sales deal-members + sales-toolbar). Every file was grep-verified unreferenced (two were referenced only by other deleted files).
  - Validation: typecheck ✓ (ui, gateway, identity, portal, admin, customer, web), jest ✓ (74 tests across the 5 apps + 56 identity tests), portal lint ✓, portal production build ✓. Note: `nx prisma-generate` for identity hit a Windows file-lock (EPERM renaming the Prisma engine DLL — pre-existing environment issue, not code); identity was typechecked and tested directly instead.
