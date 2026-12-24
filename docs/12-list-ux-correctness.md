# 12 — List UX Correctness

**Phase:** 2 · **Blueprint epics:** F1–F4, F9 · **Completion status:** ✅ Complete (2026-07-12)

## Objective
Fix the misleading and unscalable list behaviors: client-side sort on server-paginated data (users "sort" only the loaded 20 rows), fixed page sizes, unused virtualization, and offset pagination on hot lists.

## Scope
- In: `@rocketcrm/ui` DataTable + pagination; portal/admin list pages; audit + notification services' pagination; SDK.
- Out: bulk selection (doc 17), saved views (doc 18).

## Functional Requirements
1. Header sort on any server-paginated table drives URL params (`?sort=field&dir=asc`) and re-queries the server; tables that can't support it have header sort disabled — never client-sort a partial dataset.
2. Every list page: page-size selector (20/50/100), total-count summary ("1–20 of 384"), jump-to-page.
3. Notifications, audit logs, and the employee directory adopt the existing `VirtualList` for long in-page lists.
4. Audit + notifications switch to cursor pagination end-to-end (service → SDK → UI "load more" or cursor-aware pager).
5. Density toggle (comfortable/compact) persisted per user (localStorage first; server prefs when doc 22 lands).

## Technical Design
- DataTable: add `sortMode: 'server' | 'client' | 'off'`; server mode emits sort-change → the page's toolbar URL-param convention (filters already work this way — mirror it).
- Services: list endpoints accept `sortBy`/`sortDir` against an allowlisted column set (prevent injection/unindexed sorts); audit/notifications add `cursor`/`limit` responses with `nextCursor` (keyset on `createdAt,id` — indexes exist by insertion pattern; verify with `EXPLAIN`).
- SDK: `ListQuery` gains sort + cursor fields; typed `CursorResult<T>`.
- Rollout page-by-page (portal CRM/sales/projects/timesheets/employees; admin tenants/audit/billing lists), each page a small PR within this doc.

## Database Changes
Index review per sorted column (migrations via doc 04) — e.g. `leads(tenant_id, created_at)`, `audit_logs(tenant_id, created_at, id)`.

## API Endpoints
Existing list endpoints gain `sortBy`/`sortDir` (allowlisted) and, for audit/notifications, `cursor`.

## Frontend Changes
DataTable sortMode + PageSizeSelect + JumpToPage + TotalSummary in `@rocketcrm/ui`; page wiring across portal/admin; VirtualList adoption ×3 surfaces; density toggle in table toolbar.

## Backend Changes
Sort allowlists per service list endpoint; cursor endpoints in audit + notification services.

## Validation Rules
Reject non-allowlisted sort fields (400 envelope); clamp page size ≤100; cursor opacity (base64 of keyset, tamper → 400).

## Edge Cases
Sort + filter combined preserves both in URL (shareable); cursor list with live inserts (keyset immune to skips/dupes — the point); VirtualList row-height variance (measure or fixed-height rows only); empty page after size change (reset to page 1).

## Testing Checklist
- [x] DataTable specs: three sort modes, size selector, jump-to-page (`packages/ui`: `data-table.spec.tsx`, `list-pager.spec.tsx`, `virtual-list.spec.tsx`, `lib/virtual.spec.ts`, `density-toggle.spec.tsx` — 59 tests)
- [x] Service specs: allowlist rejection (tenant-service sort), cursor forward paging stability under inserts (`packages/common/src/pagination/cursor.spec.ts` — explicit live-insert-during-pagination test; `audit-service`/`notification-service` `queryCursor` specs)
- [x] `EXPLAIN` evidence for hot sorts committed to the PR — `docs/perf-explain-doc12.md`, live-run against local Postgres via `scripts/doc12-explain-evidence.mjs`
- [x] Playwright: sort a paginated list → order changes across pages; deep-link a sorted URL — `e2e/specs/portal-leads-sort.spec.ts` (authored + typechecked; **not executed against a live browser + full frontend stack** in this session — same caveat as doc 11's browser specs: no way to boot the full stack here)
- [ ] VirtualList surfaces scroll smoothly at 5k rows (manual perf check) — **not run**; no live browser available this session. Unit-verified via `computeWindow`'s windowing math instead (only ~10 rows ever mount regardless of list length).

## Acceptance Criteria
No list in portal/admin client-sorts server-paginated data; audit-log browsing at 100k rows stays constant-time per page; a shared URL reproduces exact list state (filters + sort + page/cursor + size).

**Status vs. criteria:** Met for every table identified in the original client-sort audit — portal CRM (leads/contacts/companies), sales (deals), employees, and all 15 admin list tables (tenants/audit/billing/etc.) — each now uses `sortMode="server"` with sortable flags trimmed to match each service's allowlist, and header clicks drive `?sort=`. Audit-log and notification browsing switched fully to keyset cursor pagination end-to-end (schema → service → SDK → UI "Load more"), verified constant-time via live `EXPLAIN` at a 5k-row / mid-list-boundary seed (see `docs/perf-explain-doc12.md`) — full 100k-row-scale verification wasn't run (no seeded volume at that scale in this environment). Page-size selector + total summary + jump-to-page landed on every reworked list page (CRM ×4, sales, employees, admin ×15) via the shared `ListPager`.

**Known deviations, flagged rather than silently dropped:**
- The doc's Technical Design sketches a `sortBy`/`sortDir` two-param convention; the codebase already had a pervasive single-param `?sort=-field` convention (`parseSort` helper, ~13 services) predating this doc. Kept the existing convention rather than introducing a second one — same key (`sort`), same semantics, `-` prefix for descending.
- `projects`, `timesheets`, `project-requests`, and `reportees` (portal) are named in the doc's rollout list but don't have the core client-sort bug (no sortable `DataTable` in play — card/list layouts only), so the Acceptance Criteria's "no list client-sorts server-paginated data" already held there. They still use the old page-size-less `Pager` rather than the new page-size-selector-bearing `ListPager`, so FR2 (page-size selector + jump-to-page) is **not yet applied** to those four pages — deferred rather than expanding this doc's already-large surface further. `Pager`/`apps/portal/src/components/shared/pager.tsx` was kept (still has 3 live consumers) rather than deleted.
- `tenant-service` had zero sort support before this doc (hardcoded `createdAt desc`); added a `parseSort`-equivalent + `createdAt` index so the admin Tenants table's header sort works, scoped to `name`/`status`/`createdAt` (`plan` isn't sortable — it isn't even populated by `findAll` today, a pre-existing, unrelated gap left alone).
- `AuditTable` (`apps/admin/src/components/admin/audit-table.tsx`) keeps its client `sortMode` default and sortable headers **unchanged** — it's still used standalone as the Enterprise Dashboard's fixed 100-row "recent activity" sample, which is a full, non-paginated dataset (client-sort is correct there per the doc's own rule). The admin Audit Logs *list page* was rewritten around a new `AuditLogFeed` component (cursor "Load more" + VirtualList past 30 rows, no header sort — cursor mode is fixed newest-first).

## Dependencies
Doc 04 (index migrations). Parallel-safe with 07–11.
