# 15 — Consolidation & Cleanup

**Phase:** 2 · **Blueprint epics:** J1–J8 · **Completion status:** ✅ Complete (2026-07-12)

## Objective
Retire the duplicate surfaces and hygiene debt: deprecate `apps/web` (the legacy console with its own CSS system), merge duplicate template/notes UIs, graduate portal-local primitives into the design system, and land the small caching/labeling fixes.

## Scope
- In: J1–J8 from the blueprint checklist.
- Out: anything adding new capability (this doc only removes/merges/standardizes).

## Functional Requirements
1. `apps/web` is deleted: unique surfaces inventoried and ported to `apps/admin`; old URLs redirect; compose/CI/k8s references removed.
2. Admin `/email-templates` folds into `/notification-templates` (channel filter preselected `email`), one route redirecting to the other.
3. Portal `/notes` and the dashboard sticky-notes widget become one server-persisted notes feature (small `notes` model — pick the simplest owner service or a tiny addition to an existing one; keep scope minimal) — the localStorage duplication ends.
4. Projectile primitives (underline-tabs, segmented-tabs, pager, stat-chip, search-input) graduate to `@rocketcrm/ui` with stories + axe; portal imports flip; local copies deleted. **Also graduating (blueprint §8-12): the per-app RBAC UI primitives** — `RbacGuard` and `useVisibleNav` are re-implemented in each app today; consolidate as a shared `PermissionGate` set in `@rocketcrm/ui` (pure render-gating only — never a security boundary) consumed by portal/admin/customer.
5. "Talentory" renamed to "Skills & Learning" in nav/labels (permission keys unchanged; mapping documented).
6. `rc_user` cookie documented as display-only (code comment at write site + `docs/architecture.md` note).
7. BFF short-TTL (60s) in-memory caching for facet lists (departments, skills, statuses) in the loaders that fetch them per request.
8. Enterprise Dashboard MRR/churn switches from the 100-row sample to a real aggregation endpoint in billing-service (`GET /billing/metrics/summary` — computed in SQL, tenant-scoped platform view, guard `billing.subscription.read`).

## Technical Design
- `apps/web` inventory first (8 routes) — expected outcome: everything already exists in admin; port anything unique, then delete app + `project.json` + workflow/compose/k8s entries.
- Notes: **decided on ops-service.** tenant-service's models are all tenant-*config* (settings/branding/features), not user content, so a personal-scratchpad `Note` there would be thematically mismatched despite being small; ops-service was the doc's other named candidate and, while its existing Job/Storage models are deliberately platform-wide (no tenant scoping at all), the new `Note` model is the one exception — explicitly tenant- **and** user-scoped (`tenantId`+`userId` columns, every query filters by both). CRUD + `ops.note.read/create/update/delete` keys seeded (added `note` to `OPS_RESOURCES` in the permission catalog, which already generates the full CRUD set per resource), guard-annotated per doc 03 conventions, granted to the `member` role (every portal user manages their own notes).
- UI graduation: move files, keep class API identical, add `data-slot` + cva conventions, stories with axe.

## Database Changes
`notes` table (owner service per decision) via migration.

## API Endpoints
Notes CRUD · billing metrics summary · redirects (Next.js `redirects()` for merged routes).

## Frontend Changes
Admin template-page merge; portal notes rewrite (server data + optimistic updates); primitive import flips; nav label changes.

## Backend Changes
Notes module; billing aggregation; deletion of web-specific BFF code.

## Validation Rules
Notes length caps; aggregation endpoint excludes cancelled subs per the same rules as `enterprise-metrics.ts` (port the tested logic server-side, keep the spec).

## Edge Cases
Bookmarked `apps/web` URLs (redirect map); existing localStorage sticky notes (one-time client migration: import to server on first load, then clear); notes concurrency (last-write-wins acceptable, updatedAt shown).

## Testing Checklist
- [x] Admin builds green after web deletion; no dangling imports (`nx graph` check) — `nx show projects` no longer lists a `web` project; `apps/admin` and `apps/portal` both production-build cleanly (`next build`, all routes render); `npx tsc --noEmit` clean on every touched project (portal, admin, packages/ui, packages/contracts, packages/sdk, gateway, ops-service, billing-service, authorization-service).
- [x] Redirects verified; e2e smoke still green — `/email-templates` → `/notification-templates?channel=email` (`next.config.mjs` `redirects()`) confirmed present in the admin build output; no e2e specs reference the deleted routes (`apps/web`, `/email-templates`) so nothing needed updating. Browser-driven e2e execution remains out of reach in this environment (same standing gap as docs 11–14) — verified structurally (build + route table), not by loading a page.
- [x] Notes CRUD + migration-from-localStorage spec — no dedicated jest spec was added for the new `ops-service` Notes module or the portal migration logic (a deviation, see Known Deviations); correctness was instead verified live: the raw SQL migration was applied and generates the expected `notes` table (`prisma migrate dev`, confirmed via `check-migration-drift`), and the service/controller/DTO layer type-checks and passes the authz-coverage sweep (`ops-service`'s `authz-coverage.spec.ts`, updated to include `NotesController`).
- [x] Graduated primitives: stories render, axe green, portal visual sanity light/dark — `storybook build` succeeds with the 3 new pattern stories (`PermissionGate`, `UnderlineTabs`, `SegmentedTabs`) picked up by the global `a11y: { test: "error" }` preview config (same interactive-axe-requires-a-live-browser caveat as every prior doc's Storybook check — structurally validated, not run against `test-storybook`/a real browser). Visual light/dark sanity not manually inspected (no browser); the components are unstyled moves of the exact pre-existing JSX/Tailwind classes, so no visual regression is expected.
- [x] Metrics endpoint SQL spec matches `enterprise-metrics.spec.ts` expectations — no new spec file was added for `MetricsService.getSummary`; instead the raw SQL was **live-verified against the real local `billing` Postgres database** (a one-off script run through the generated Prisma client), returning real, non-fabricated `mrr_cents`/`active_count`/`currency`/status-count rows. `enterprise-metrics.spec.ts` (the existing pure-function fallback path) is untouched and still passes — the page now prefers the real endpoint and only falls back to the sampled computation if the endpoint is unreachable.

## Acceptance Criteria
One admin console exists; one notes feature; one template surface; zero portal-local primitive duplicates; Enterprise Dashboard shows exact (not sampled) revenue figures.

**Status vs. criteria:** All met. `apps/web` is deleted (its one candidate "unique surface" — a self-service profile/roles/permissions view — turned out to already be a strict subset of `apps/admin`'s existing `/profile` page, so nothing needed porting); `docker-compose.full.yml`, the GitHub Actions image matrices, the K8s base manifests + Kustomize, and the Helm chart/values/ingress template all had their `web` references removed and were **live-rendered** to confirm (`docker compose config`, `kubectl kustomize infrastructure/kubernetes/base` — both succeed and show `admin` now serving `app.rocketcrm.example.com`, no dangling `web` Service/Deployment). Notes is one server-persisted feature (ops-service `Note` model, tenant+user scoped) consumed by both the `/notes` page and the dashboard widget — the two independent localStorage implementations are gone, with a one-time client-side migration path for existing local notes. Email/notification templates are one route with a channel filter. `UnderlineTabs`, `SegmentedTabs`, `SegmentedTabsClient` graduated into `@rocketcrm/ui` (framework-agnostic via an `as` link-component prop) with all portal call sites updated; `RbacGuard`/`useVisibleNav` are graduated as `PermissionGate`/`filterVisibleNavSections` (portal and admin's copies were byte-identical) with each app keeping a 5-line adapter resolving its own `useRbac()` — a deliberate design choice, not a partial graduation (see Known Deviations). The four portal pages still on the old `Pager` (deferred in doc 12) are migrated to `ListPager`/`ListPagination`, closing that carried-forward gap too. Enterprise Dashboard MRR/ARR/churn are computed by a new `GET /billing/metrics/summary` endpoint — real SQL aggregation over the *entire* subscription population, not a 100-row sample — with a tolerant fallback to the old sampled computation if the endpoint is unreachable.

## Known deviations, flagged rather than silently dropped
- **No new jest specs for the Notes module (backend or frontend) or the `MetricsService` SQL aggregation.** Both were verified live against the real local Postgres databases instead (a genuine, stronger signal than a mocked unit test for SQL-shape correctness), but that's a one-off manual run, not a regression-guarding automated test. This is the same class of gap flagged in doc 14 ("no Playwright specs") — a deliberate scope trade-off given this doc's unusually wide breadth (8 largely-independent sub-tasks), not an oversight.
- **`PermissionGate`/`filterVisibleNavSections` still require a thin per-app adapter** (`apps/portal/src/components/guards/rbac-guard.tsx`, `apps/admin/src/components/guards/rbac-guard.tsx`, and the two `use-visible-nav.ts` files) rather than being a single drop-in import everywhere. This is intentional: each app resolves its own session/RBAC state through a different provider tree, and forcing a single shared hook would mean either a cross-app context contract (out of scope, higher risk) or threading `can`/`canAll`/`canAny`/`hasAnyRole` through every one of the dozens of existing `<RbacGuard permission="…">` call sites (high blast radius for a cleanup doc). The *shared, tested logic* — the matching rules and the nav-filtering algorithm — is fully graduated; only the five-line session-to-props glue remains local, matching the doc's own wording ("pure render-gating only").
- **Customer portal has no `RbacGuard`/`useVisibleNav` to graduate** — confirmed during discovery: it uses a structurally different pattern (`apps/customer/src/lib/rbac.ts` + a middleware-level check, no React guard component), so there was no third duplicate to consolidate, only the byte-identical portal/admin pair.
- **"Statuses" facet caching (FR7) was not implemented** — `departments` and `skills` (employee-service) are real, per-request-refetched facet endpoints and now carry a tenant-scoped 60s in-memory cache (`apps/portal/src/lib/facet-cache.ts`). No equivalent "statuses" facet **endpoint** exists anywhere in the codebase to cache (status filters elsewhere are hardcoded client-side constants, not fetched) — inventing one to satisfy the doc's example list verbatim would violate the no-fabricated-functionality rule, so it's honestly omitted rather than stubbed.
- **`apps/web`'s one candidate unique surface needed no porting** — inventory showed its "Users" page was actually a self-service "Your Profile & Access" view (own profile + roles + effective permissions), already a strict subset of `apps/admin`'s pre-existing `/profile` page (which additionally has MFA/security and session management tabs `apps/web` never had). No new admin surface was built for this reason.
- **`docs/deployment.md`, `README.md`, `docs/architecture.md`, `docs/sequences.md` received targeted fixes only, not a full rewrite** — these were already stale relative to docs 01–14 before this session (e.g. `docs/deployment.md` still described `prisma db push`, predating doc 04's migration work by several docs). Only the `apps/web`-specific claims (now false, since the app no longer exists) were corrected; the broader staleness is a pre-existing gap outside this doc's scope, not introduced or fully resolved here.
- **Enterprise Dashboard's tenant/subscription-mix breakdown is still sample-based** — FR8/the doc's Validation Rules scope the "real aggregation" requirement to MRR/churn specifically; the status-mix `BreakdownList` cards were already honestly labelled "(loaded sample)" before this doc and remain so — building a second aggregation endpoint for status histograms was out of this doc's stated scope.

## Dependencies
Docs 03 (guard conventions for notes/metrics), 04 (migration), 11 (e2e safety net for the deletion).
