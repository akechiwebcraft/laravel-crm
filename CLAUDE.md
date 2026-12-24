# AKechi CRM — Operating Guide

Multi-tenant CRM/PSA SaaS platform in an Nx monorepo: 22 NestJS+Prisma microservices (database-per-service, 152 models) behind an API gateway (8080), 4 Next.js BFF frontends — portal (3100), admin (3200), customer (3400), marketing (3300) — design system `@rocketcrm/ui`, typed `@rocketcrm/sdk`, infra for Compose/GitHub Actions/AKS Helm/Terraform (Azure). (The legacy admin-console `apps/web` was deprecated and deleted in doc 15 — **a different, new `apps/web` exists again as of ~2026-09**, undocumented anywhere in `docs/`: the target of an in-progress "single-app collapse" merging marketing/portal/admin/customer into one deployable app against a consolidated `@rocketcrm/db` Prisma schema. See `docs/MASTER_PROGRESS.md`'s top entry and the inline comments in `apps/web/src/lib/{env,types,navigation}.ts` for what's actually landed so far — treat those comments as the closest thing to a spec until this gets a real numbered doc.)

## Documentation — single source of truth

The implementation roadmap lives in **`docs/`**:

- **[docs/Enterprise_Blueprint.md](docs/Enterprise_Blueprint.md)** — the full 2026-07-10 enterprise audit & transformation blueprint (scores, completion matrix, RBAC matrix, missing tables/APIs/components/workflows, tech debt, roadmap, epic checklists A–L).
- **[docs/MASTER_PROGRESS.md](docs/MASTER_PROGRESS.md)** — roadmap phases, per-document status, blockers, change log. **Check this first every session.**
- **`docs/01-*.md` … `docs/30-*.md`** — sequential implementation documents, one phase/feature each. `01`–`29` = the phase 0–5 breadth program (complete); `30`+ = phase 6 module-depth passes, starting with [30 — Work Management Suite](docs/30-work-management-suite.md).

## Implementation workflow (binding)

1. Work the numbered docs **strictly in numerical order**; never two at once.
2. Complete **100% of a document** — all Acceptance Criteria pass, Testing Checklist fully checked — before opening the next.
3. Per-document loop: read fully → implement everything → verify (typecheck/lint/test/build per touched project) → fix all issues → mark the doc's Completion Status → update `MASTER_PROGRESS.md` → only then proceed.
4. Blocked? Record it in MASTER_PROGRESS Blockers; do not skip ahead.

## Current state (2026-07-21)

**Docs 01–30 complete. Phase 6 (module depth) opened with doc 30 — Work Management Suite — which is now complete across all eight workstreams (2026-07-21).** `MASTER_PROGRESS.md` is authoritative; the historical detail below stops at doc 15.

**Phase 1 security gate complete (docs 01–06); Phase 2 fully closed (docs 07–15 done) — Phase 3 begins with doc 16 (SSO & SCIM).** Permission dialect unified (doc 01); `@rocketcrm/authz` guard package with permVersion invalidation (doc 02); server-side deny-by-default authorization enforced in all 22 services (doc 03); Prisma migration baselines + `migrate deploy` everywhere + CI drift check (doc 04); in-cluster NetworkPolicies + `InternalAuthMiddleware` defense-in-depth on every service (doc 05); RBAC administration — per-user overrides/delegations/access-requests, hardened role CRUD, and the first admin RBAC UI (doc 06); password reset UI + user invitations, closing a critical `@Internal()` privilege-escalation gap found along the way (doc 07); tenant password/session policies, idle timeout, live permVersion-drift (doc 08); pino structured logging + Prometheus `/metrics` + OTel tracing on every service/gateway, real gateway health aggregation, notification queue metrics, ops-service log query (Loki/Azure), admin Queues/System Logs/App Insights pages wired to real data, and a free-tier Prometheus+Grafana+Loki+Jaeger stack in `docker-compose.full.yml` (doc 09); `DEPLOY_PROFILE` fleet visibility on every `/health`, Redis-backed gateway rate limiting (fail-open, plus a stricter auth-route class), Helm HPA + a staging values overlay, a GitHub Actions deploy pipeline (build-once → GHCR+ACR → staging auto-deploy → smoke → manual-approval production → smoke, with automatic rollback on smoke failure), a compose-boot CI job, and the Azure/free-tier failover runbook + `verify.sh` + `rollback.sh` (doc 10); a Playwright `e2e` project (3 app smoke journeys × 3 viewports + axe scans, plus a gateway authz route sweep generated from the live route table), `@rocketcrm/sdk`/`@rocketcrm/ui` unit test suites stood up from scratch (99.29%/98.76% line coverage on their doc-scoped surface), Next-16-aware bundle-size budgets gating CI, and a real load-test baseline (`docs/perf-baseline.md`) — the authz sweep and load baseline were live-verified against a locally-booted service subset this session, which also turned up and fixed two real environment gaps: no user anywhere held an RBAC role assignment (fixed via seeded QA fixtures), and `provision-dbs.mjs` was missing 7 of 22 service databases (doc 11); `DataTable` gained `sortMode`/`density`, and every server-paginated sortable table across portal (CRM ×3, sales, employees) and admin (all 15 list tables) now drives `?sort=` server-side instead of client-sorting the loaded page — cross-checking each table's columns against its service's real sort allowlist along the way caught and fixed 7 columns silently claiming to sort fields the server ignored, plus `tenant-service` had zero sort support at all (added). New `@rocketcrm/ui` pagination primitives (`ListPager`: total summary + page-size selector + jump-to-page) replaced the page-size-less `ListPagination` across those same lists; `VirtualList` graduated into `@rocketcrm/ui` and got adopted in notifications, a new admin `AuditLogFeed`, and the employee directory. Audit + notification services switched to end-to-end keyset cursor pagination (new `@rocketcrm/common/pagination/cursor`, new SDK cursor methods/types), with all three services' hot indexes gaining an `id` tiebreaker — live-verified via `EXPLAIN (ANALYZE, BUFFERS)` against a 5k-row seed showing real index scans, not table scans (`docs/perf-explain-doc12.md`). `DensityToggle` (comfortable/compact) added and wired into both apps' shared toolbars, portal reusing the Settings page's existing localStorage key (doc 12). `/actions` rebuilt from a static empty-state placeholder into a real unified approvals inbox aggregating timesheets, deal governance, WBS plans and project requests — each service gained a new permission-guarded `GET <module>/approvals/pending` endpoint (sales needed a new sibling `deals/governance` controller since its existing one nests under `deals/:id`); a new portal loader runs all four in parallel via `Promise.allSettled` (one failing module degrades to a section error card, others still render) into a shared `PendingAction` shape designed as the doc-24 workflow-engine swap seam, rendered by a client inbox with module tabs, oldest-first ordering, and optimistic approve/reject-with-rollback; the sidebar "My Actions" icon gained a live pending-count badge. Also fixed FR4: every list page's `EmptyState` `action` prop was wired only for the "filtered → Clear filters" case, so a genuinely empty list (leads/contacts/companies/projects/internal-projects/tickets) showed no call-to-action at all — now shows each module's existing create entry point. Sales revenue/forecast charts converted from hand-rolled div bars to the shared `ChartContainer` (doc 13). A new `@dnd-kit`-based `AccessibleBoard` pattern component (`@rocketcrm/ui`) replaced native HTML5 drag-and-drop on the sales pipeline, task kanban (which had zero DnD before), and sticky notes — pointer/touch drag plus a "Move to…" menu as the guaranteed keyboard-accessible cross-column path; the timesheet week editor gained a `<400px` stacked mobile layout; a new real WCAG contrast-math script (`scripts/check-dark-contrast.mjs`, CI-gated) found and fixed a genuine dark-mode AA failure on the destructive token; the customer portal gained breadcrumbs (doc 14). **Doc 15 (Phase 2's final doc) closed out the consolidation/cleanup backlog**: `apps/web` deleted outright (its only candidate unique surface was already a strict subset of admin's `/profile`) with every compose/CI/K8s/Helm reference removed and live-rendered clean (`docker compose config`, `kubectl kustomize`); admin `/email-templates` merged into `/notification-templates` with a channel filter; a new server-persisted Notes feature (`Note` model on ops-service, tenant+user scoped) replaced two independent localStorage implementations; portal's tab/pager primitives graduated into `@rocketcrm/ui` (`UnderlineTabs`/`SegmentedTabs`/`SegmentedTabsClient`) alongside `RbacGuard`/`useVisibleNav` as `PermissionGate`/`filterVisibleNavSections` (portal+admin were byte-identical); "Talentory" renamed to "Skills & Learning"; a 60s tenant-scoped facet cache added for departments/skills; and Enterprise Dashboard MRR/ARR/churn now come from a real SQL aggregation endpoint (`GET /billing/metrics/summary`, live-verified against the real local billing database) instead of a 100-row client sample. Phase 0 quick wins landed 2026-07-07. Known gaps carried forward (see MASTER_PROGRESS Blockers): no admin-facing user directory, RBAC scope fields stored but not resolution-enforced, no git remote/GitHub Actions runner/Helm/Terraform binary/Azure credentials in this dev environment (Docker itself is available, used this session for `docker compose config` and `kubectl kustomize`), docs 11–14's browser-dependent Playwright specs are authored and CI-wired but not yet executed against a live browser + full frontend stack; doc 15 added no new jest specs for the Notes backend or the billing metrics SQL aggregation (live-DB verification substituted instead); `PermissionGate`/`filterVisibleNavSections` still need a 5-line per-app session adapter, not a single drop-in hook (a deliberate design choice, not a partial graduation).

## Working rules

1. **Server-side deny-by-default**: every new controller route gets `@RequirePermission` or explicit `@Public()` (once doc 02 lands).
2. **No permission strings in component logic** — only in config registries (`navigation.ts`, action/widget registries) using catalog keys.
3. **Migrations only** once doc 04 lands; `db push` never in deployed environments.
4. **No fabricated data, ever**: stubs are honest `ModuleStub`s; observability wires to real telemetry or stays a stub.
5. **Every mutation emits a contract event** → audit + notification.
6. **Tenant scoping is a service concern**: every query filters by stamped `x-tenant-id`.
7. **A11y is CI**: Storybook axe stays failing-on-violation; no DnD without keyboard + touch paths.
8. **Money is integer cents + explicit currency.**
9. **Secrets fail fast in production** (zod `.superRefine` pattern, see gateway/identity env schemas).
10. **Standard envelope everywhere**: `{ success, message, data, errors, meta }`; routes under `/api/v1`.

## Production deployment — what is actually live

**`apps/web` is the whole product in production**, deployed as the single Vercel
project `akechi-crm-web` and served at **https://crm.akechiwebcraft.com**. It is
one frontend (marketing site + CRM portal), one backend (its own Route Handlers
and `src/server/**`) and one database (a Neon Postgres holding the consolidated
`@rocketcrm/db` schema). Same shape akechi-trade and akechi-lms use: the product
owns a subdomain.

**Nothing in `services/` or `apps/gateway` is deployed.** Every domain apps/web
serves reads and writes `@rocketcrm/db` in process — `GATEWAY_URL`,
`src/lib/gateway.ts` and `src/lib/sdk.ts` are gone, and so are marketing's
BILLING_SERVICE_URL / CRM_SERVICE_URL / KNOWLEDGE_BASE_SERVICE_URL. The 31
services remain the reference implementation each `src/server/<domain>` module
was ported from, and the source of truth for any domain not yet ported; they are
not running anywhere.

- **Build** (`apps/web/vercel.json`): `npm run db:generate` → `prisma migrate
  deploy` → `npm run db:seed` → `nx build @rocketcrm/web`. The build goes through
  nx so `dependsOn: ["^build"]` builds `@rocketcrm/{config,common,contracts,db}`
  first — their `dist/` is NOT in git, so a build that skips them fails with
  "Can't resolve '@rocketcrm/contracts'".
- **Migrations** run with `DATABASE_URL` overridden to `DATABASE_URL_UNPOOLED`.
  Neon's default URL is PgBouncer-pooled and cannot hold the session advisory
  lock `migrate deploy` takes. The schema deliberately has no `directUrl` — see
  the datasource comment for why that would break every local `prisma generate`.
- **Seeding** is idempotent and runs on every deploy. `migrate deploy` alone
  leaves 253 empty tables, which is unusable rather than merely empty: RBAC
  denies by default, so with no permission catalog every authenticated route
  403s. The owner account is created only when `SEED_ADMIN_EMAIL` and
  `SEED_ADMIN_PASSWORD` are both set — never seed a default credential.
- **basePath** comes from `NEXT_PUBLIC_BASE_PATH`, empty in production. Set it to
  `/akechi-crm` only behind the root site's Multi-Zones proxy;
  `src/lib/api-client.ts` reads the same variable, because client-side fetches
  are not prefixed automatically the way `<Link>` is.
- **Not provisioned**: Upstash Redis (free tier allows one database per account
  and akechi-lms holds it). `src/server/shared/cache/redis.ts` fails open, so
  grants resolve live per request instead of from cache — correct, just slower.
- **Deploy from the repo root**, not `apps/web`: the build commands `cd ../..`,
  and the project's Root Directory is already `apps/web`. The HEAD commit's
  author must be `akechiwebcraft@gmail.com` or Vercel refuses the deployment.

**Still on the old architecture**: `apps/admin`, `apps/customer`, `apps/portal`
and `apps/marketing` are NOT deployed and still call the gateway. apps/web
contains ported equivalents of marketing and part of portal only.

## Hosting policy — Azure-first, free-service fallback

Primary target is **Azure** (AKS/Flexible Postgres/Key Vault/App Insights per `infrastructure/`). **If an Azure service is down or unavailable, fall back to the free equivalent**: Postgres → Neon/Supabase free tier or local Docker · Redis → Upstash free tier · blob → Cloudflare R2/MinIO · registry → GHCR · secrets → GitHub encrypted secrets · telemetry → Grafana Cloud free/self-hosted Prometheus+Grafana+Loki · email → Brevo/Resend free tier · DNS/CDN → Cloudflare free · Next.js hosting → Vercel free tier. Rules: no cloud-provider SDKs in app code (env-var connection strings over standard protocols; adapters with driver selection, e.g. `STORAGE_DRIVER=azure-blob|s3|local`); `docker-compose.full.yml` must always boot the full stack (ultimate fallback); failover = documented connection-string swap (doc 10). Full matrix: blueprint §13.

## Build & environment gotchas

- Keep `NODE_ENV` out of build env — nx dotenv loading poisons `next build` (each frontend's `project.json` pins `NODE_ENV=production` on build targets).
- Windows: `nx ...:prisma-generate` can EPERM on the Prisma engine DLL (file lock) — run `npx tsc`/`npx jest`/prisma CLI directly in the service dir instead.
- A stale `tsconfig.app.tsbuildinfo` can make `nest build`/`tsc --incremental` silently emit **nothing** (exit 0, no `dist/`, no error) — hit twice now (doc 09's project-service, doc 11's gateway). If a build "succeeds" but `dist/main.js` is missing, delete the `*.tsbuildinfo` in that project root and rebuild.
- Local no-Docker run: local Postgres `postgres/1234`, no Redis, via `scripts/provision-dbs.mjs` + `.vscode/tasks.json`.
- `rc_user` cookie is display-only (httpOnly; a cache, not a security boundary — see `docs/architecture.md`) — never treat its permissions as authoritative.
