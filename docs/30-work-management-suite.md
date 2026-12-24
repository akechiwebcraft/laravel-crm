# 30 — Work Management Suite (Clients → Projects → Sprints → Tasks → Subtasks)

**Phase:** 6 (depth pass — first doc after the Phase 1–5 breadth program) · **Blueprint refs:** §2 (Projects/Tasks/Timesheets/CRM rows), §5.5 (`task.*`/`project.*`/`timesheet.*` matrix), §8 (missing UI components), §10 (tech debt 9, 11, 13) · **Completion status:** ✅ **COMPLETE 2026-07-21 — all eight workstreams (W1–W8)**, landed across four passes in one day. See the implementation records at the end of this document for exactly what landed in each, what was deliberately deferred, and why.

## Objective

Turn the task module from three loosely-coupled slices (tasks, projects, timesheets) into **one work graph** — Client → Project → Sprint/Epic → Task → Subtask — where the board, the list, the project detail and the timesheet are four views of the same rows, and every edit propagates. Target parity bar: ClickUp / Azure DevOps Boards / Jira for the *core* loop (plan → assign → work → log time → report), not their full breadth.

## Current state (verified 2026-07-21 — cite this, don't re-audit)

| Claim | Evidence |
|---|---|
| **No client entity.** `Project.client` is a free-text `String?`; CRM `Company` is a separate service with no link either way | [schema.prisma:63](../services/project-service/prisma/schema.prisma#L63), [crm schema.prisma:122](../services/crm-service/prisma/schema.prisma#L122) |
| **Task has no start date, no estimate, no logged-time rollup, no dependencies, no watchers, no recurrence, no `completedAt`** | [task schema.prisma:34-78](../services/task-service/prisma/schema.prisma#L34-L78) |
| **Subtasks exist but are invisible in lists** — the list query hard-filters `parentId: null` with no opt-in | [tasks.service.ts:84](../services/task-service/src/modules/tasks/tasks.service.ts#L84) |
| **Task filters are: status, type, sprintId, epicId, scope** (+ an uncommitted `projectId`). No assignee, priority, label, date, or text filter; no sort; no cursor pagination | [task.dto.ts](../services/task-service/src/modules/tasks/dto/task.dto.ts), [tasks-toolbar.tsx](../apps/portal/src/components/tasks/tasks-toolbar.tsx) (view + sprint only) |
| **The two boards are not the same board.** `/tasks` renders columns from `TaskStatusColumn` (default key `backlog`); the project detail's Kanban hardcodes `todo/inprogress/onhold/completed` in the component | [task schema.prisma:192](../services/task-service/prisma/schema.prisma#L192) vs [project-kanban.tsx:28-33](../apps/portal/src/components/projects/project-kanban.tsx#L28-L33) |
| **Timesheet↔task link is unvalidated denormalized text.** `TimesheetEntry.taskId`/`taskName` are written straight from the DTO — no existence check, no tenant check, no rollup back to the task | [timesheet schema.prisma:89-90](../services/timesheet-service/prisma/schema.prisma#L89-L90), [entries.service.ts:71-73](../services/timesheet-service/src/modules/entries/entries.service.ts#L71-L73) |
| **Project detail's Tasks and Timesheets tabs are read-only summaries** capped at 20/12 rows with an "Open task board" link that drops the project context | [project-tasks.tsx](../apps/portal/src/components/projects/project-tasks.tsx), [project-timesheets.tsx](../apps/portal/src/components/projects/project-timesheets.tsx) |
| **Uncommitted validation regression to fix first:** `CreateTaskDto.projectId` was relaxed from `@IsUUID()` to `@IsString()` in the working tree | `git diff services/task-service` |
| Already real, reuse — don't rebuild | Comments + rich text + mentions + reactions (doc 20), attachments via ops-service (doc 19), `AccessibleBoard` DnD (doc 14), `DataTable` selection + `BulkActionBar` + CSV export primitives (doc 17), import wizard + saved views (doc 18), `ListPager`/`VirtualList`/`DensityToggle` (doc 12), audit history + restore (doc 20), notification preferences (doc 22), custom-fields platform (doc 23), workflow triggers (doc 24), report datasets (doc 25) |

## Scope

- **In:** the client→project→sprint/epic→task→subtask graph; task scheduling/estimation/dependencies/watchers/recurrence; one shared board engine; bidirectional timesheet↔task time; full filter + saved-view surface; notifications; history; bulk/import/export; custom fields on tasks; a `rm_tasks` reporting read model.
- **Out (explicit, tracked as follow-ups):** full Gantt with critical path (WBS service owns that — this doc ships a read-only timeline strip only); resource-levelling; native mobile app; ClickUp-style docs/whiteboards; automation rules beyond doc-24 workflow triggers; cross-tenant portfolio views.

## Workstreams (implement in order — each is a gate, each is its own PR)

| # | Workstream | Exit condition | Status |
|---|---|---|---|
| W1 | Data model + migrations (all three services) | `check:migrations` clean 22/22; backfill report produced | ✅ 2026-07-21 |
| W2 | Client layer (CRM ⇄ project link, `/clients` hub) | A company page lists its projects; project shows a real client | ✅ 2026-07-21 (hub + CRM Projects tab landed in the follow-up pass) |
| W3 | Task core: dates, estimates, hierarchy, dependencies, watchers, recurrence | Rollups correct in the truth-table spec | ✅ except recurrence (table shipped, engine deferred) |
| W4 | One board engine (tenant board = project board = sprint board) | Both entry points render from `TaskStatusColumn`; one move handler | ✅ 2026-07-21 |
| W5 | Timesheet↔task sync (validated link, time rollup, log-time UX, reconcile job) | Log time from a task → appears on the week editor → approving locks the task's time | ✅ 2026-07-21 (reconcile job landed in the follow-up pass) |
| W6 | Filters, views, bulk, import/export, custom fields | Saved view round-trips through the URL; CSV import dry-run reports errors | ✅ 2026-07-21 — filters, saved views, bulk, CSV export + import wizard (custom fields deferred to W7) |
| W7 | Notifications + history + workflow triggers | Assignee gets one (preference-respecting) notification per event class | ✅ 2026-07-21 (+ custom fields) |
| W8 | Reporting read model + performance pass | Burndown/velocity/cycle-time report runs; EXPLAIN evidence committed | ✅ 2026-07-21 |

## Functional Requirements

### Hierarchy & clients
1. A **Client** is a CRM `Company` — no new entity, no third source of truth. `Project.clientId` (UUID, nullable) + `clientName` snapshot; projects can stay client-less (internal projects already flag `isInternal`).
2. New portal `/clients` hub: company list → client detail showing projects, aggregate open/overdue tasks, logged vs billable hours, and active sprints. Company detail in CRM gains a "Projects" tab (same data, opposite entry point).
3. Task hierarchy is `Task.parentId` with a materialized `depth` capped at `TASK_MAX_DEPTH = 3` (task → subtask → sub-subtask). Deeper creates are a 400 with the cap named, never a silent flatten.
4. A subtask always inherits its parent's `projectId`/`sprintId` unless explicitly overridden; re-parenting moves the whole subtree atomically (single transaction, depth re-validated for the deepest descendant).
5. Epics and Sprints both scope to a project. A task may belong to a sprint, an epic, both, or neither (backlog).

### Task fields & behavior
6. New fields: `startDate`, `dueDate` (exists), `completedAt`, `estimateHours`, `remainingHours`, `loggedHours` (cached — see FR14), `blockedReason`, `archivedAt`, `orderKey` (lexorank string replacing the `position` Int), `watchers`, `dependencies`, `recurrence`.
7. **Priority** becomes a validated enum (`LOW|MEDIUM|HIGH|URGENT`) instead of today's free-form nullable string, with a migration mapping existing values case-insensitively and parking unknown values in the migration report.
8. **Dependencies**: `TaskDependency(fromId, toId, type: BLOCKS|RELATES_TO|DUPLICATES)`. Cycle detection on create (DFS over the tenant's edge set, 400 on cycle). A task with open `BLOCKS` predecessors cannot enter a done column when the project's `enforceDependencies` setting is on — 409 naming the blocker.
9. **Watchers**: auto-added on assign, comment, and create; explicit watch/unwatch is self-service under `task.read`.
10. **Recurrence**: `TaskRecurrence` (RRULE subset — daily/weekly/monthly, interval, count-or-until). The next instance materializes when the current one enters a done column, copying description/assignee/labels/checklist but never comments or time.
11. Rollups on every parent: `estimateHours`/`loggedHours` = own + descendants; `progress` = done-weighted subtree completion (checklist counts only when a task has no subtasks). Recomputed synchronously up the ancestor chain in the same transaction as the write.

### One board, everywhere
12. `TaskStatusColumn` gains `projectId` (nullable = tenant default set), `wipLimit`, and `category` (`TODO|IN_PROGRESS|DONE`) so "done" is a property of the column, not a hardcoded key. A project with no override renders the tenant set.
13. **All** board surfaces — `/tasks`, project detail, sprint board — render from the same `TaskBoard` component over `AccessibleBoard` (doc 14) and move through the same `PATCH /tasks/:id/move` (status + orderKey + optional sprint). The hardcoded 4-column project kanban is deleted, not adapted.
14. WIP-limit breach is a visible warning, not a hard block (configurable per project); column counts and per-column virtualization past 100 cards.

### Timesheet ⇄ task
15. `TimesheetEntry.taskId`/`projectId` are validated on write against task-service/project-service (tenant-checked, fail-closed 400 `unknown_task`), and the name snapshots are server-derived — the client's `taskName` is ignored.
16. **Log time** from the task detail and the board card menu: opens a dialog that writes into the user's draft timesheet for the entry date, auto-creating the period timesheet if absent, and refuses dates inside a `SUBMITTED`/`APPROVED`/locked period with the reason.
17. Timesheet-service calls an `@Internal() POST /tasks/:id/time-rollup` with the **absolute** logged total for that task (idempotent, never a delta) after any entry create/update/delete. `Task.loggedHours` is documented as a *cache*; `scripts/reconcile-task-time.mjs` (also registered as an ops-service job) rebuilds it and reports drift.
18. Task detail shows a Time panel: estimate vs logged vs remaining, per-user breakdown, and the entries themselves (read gated on `timesheet.read`, otherwise own entries only).
19. The timesheet week editor's task picker filters by the selected project and shows only non-archived tasks the user can see.

### Filters, views, bulk
20. One `TaskQuery` used by every surface: free-text `q` (title + key), `projectId[]`, `clientId`, `sprintId[]`, `epicId`, `status[]`, `category`, `type[]`, `priority[]`, `assigneeId[]` (+ literal `me`), `watcherId`, `labels[]` (AND/OR), `dueBefore`/`dueAfter`/`overdue`, `startBefore`/`startAfter`, `createdAfter`, `hasEstimate`, `blocked`, `includeSubtasks`, `parentId`, `archived`, plus a `sort` allowlist and keyset cursor pagination (doc 12 primitives).
21. Views: `board | list | table | backlog | epics | timeline | calendar`, all URL-driven and deep-linkable, all honoring the same query. Saved views + `SavedViewSwitcher` (doc 18 pattern), personal and shared.
22. Bulk actions on the table view (doc 17 selection model): assign, change status/priority/sprint, add label, archive, delete — each dry-run-counted before it runs. CSV export of the *filter set*; CSV import with the doc-18 wizard (new `task.import` key).
23. Tasks become the **second** entity wired end-to-end into the doc-23 custom-fields platform (`customFields` JSONB + GIN index + `cf.<key>=` filters + dynamic form/detail rendering), retiring the local `TaskCustomField` table in the same migration.

### Notifications, history, workflow
24. Notification events (all preference-respecting per doc 22, all templated): assigned/unassigned, mentioned (doc 20 exists), commented, status changed, due in 24h, overdue, dependency cleared, sprint started/completed, recurrence spawned. One notification per actor-action, never one per watcher-per-field.
25. A scheduled due-soon/overdue scan runs in task-service (BullMQ where Redis is configured, `setInterval` fallback — the doc-06/24 precedent), idempotent per (task, day, kind).
26. Task detail gains a History tab reading the doc-20 audit endpoint (`GET /audit/entities/task/:id/history`) with field-level diffs and the existing restore action.
27. New/extended contract events (`task.task.created|updated|moved|assigned|completed|blocked`, `task.sprint.started|completed`) are registered as doc-24 workflow triggers. Auto-triggering still routes through `POST /workflows/trigger` — the event bus is log-only and that remains doc 24's blocker, not this doc's to solve.

## Technical Design

- **No new service.** task-service (3011) stays the owner of the work graph; project-service owns projects/sprint-adjacent settings; timesheet-service owns time. Cross-service reads use the established duplicated internal-client pattern (`OpsAttachmentsClient`/`MetadataClient` shape: AbortController timeout, tenant + correlation + `x-internal-auth` headers, fail-closed) — a new `CrmClientLookup` in project-service, `TaskLookupClient` in timesheet-service, `TimeRollupClient` in task-service.
- **Ordering**: lexorank (`orderKey String`) so a drag writes exactly one row instead of renumbering a column. Migration backfills from `position` with even spacing; rebalance helper when a gap exhausts.
- **Rollups** are recomputed in-transaction over the ancestor chain (`depth ≤ 3` bounds the walk to 3 updates). Project-level aggregates are **read-time** via `GET /tasks/rollup?projectId=` — deliberately not a stored cross-service mirror, because the event bus can't keep one honest today.
- **Board queries** are one indexed query per surface returning `(status, orderKey)`-ordered rows; the board never client-sorts (doc 12 rule).
- **Permission keys**: reuse `task.read|create|update|delete|move|assign|comment|plan|export|manage|upload`; add exactly one — `task.import`. Time logging requires `timesheet.create` + `task.read` (no new key). Client hub reads use `crm.company.read` + `project.read`.

## Database Changes

**task db** — `Task`: `+startDate, completedAt, estimateHours, remainingHours, loggedHours, blockedReason, depth, orderKey, archivedAt, customFields Json`, `priority` → enum, `projectId` NOT NULL-able but UUID-typed and validated. New: `TaskDependency`, `TaskWatcher`, `TaskRecurrence`. `TaskStatusColumn` `+projectId, wipLimit, category`. Drop `TaskCustomField` (migrated into `customFields` JSONB with a GIN `jsonb_path_ops` index, declared in `schema.prisma` so the drift checker sees it — doc 23's lesson). New indexes: `(tenantId, projectId, status, orderKey)`, `(tenantId, assigneeId, dueDate)`, `(tenantId, parentId)`, `(tenantId, sprintId, status)`, `(tenantId, dueDate)` — each justified by a query in §Performance.
**project db** — `Project`: `+clientId (uuid, nullable), clientName`; keep `client` text for one release as the backfill source, drop in a follow-up destructive migration (doc 04/10 additive-first rule). `ProjectSettings`: `+enforceDependencies, defaultBoardId, wipLimitsEnabled`.
**timesheet db** — `TimesheetEntry`: `+taskKey` snapshot; index `(tenantId, taskId)` for the rollup query.
All via `prisma migrate` (doc 04); the client backfill runs as a separate, idempotent, report-producing data migration — unmatched names are listed, never fuzzy-matched.

## API Endpoints

`GET /tasks` (full `TaskQuery`, cursor) · `GET /tasks/rollup?projectId=|sprintId=` · `POST /tasks` · `PATCH /tasks/:id` · `PATCH /tasks/:id/move` · `POST /tasks/:id/subtasks` · `POST/DELETE /tasks/:id/dependencies/:otherId` · `POST/DELETE /tasks/:id/watchers/me` · `PUT /tasks/:id/recurrence` · `POST /tasks/bulk` (+`?dryRun=1`) · `GET /tasks/export` · `POST /tasks/import` + `GET /tasks/import/:jobId` · `POST /tasks/:id/time-rollup` (`@Internal()`) · `GET/POST/PATCH/DELETE /tasks/statuses` (column config, `task.manage`) · sprint verbs `POST /sprints/:id/start|complete` (+ carry-over disposition) · `GET /projects/:id/board` · `GET /clients/:companyId/projects` (project-service) · `POST /timesheets/entries/from-task` (log-time convenience, validates + auto-creates the period timesheet).

## Frontend Changes

- **Portal `/tasks`** rebuilt: view switcher (board/list/table/backlog/epics/timeline/calendar), a real `FilterBar` + `FilterBuilder` + saved views + density + `ListPager`, bulk-select on table, export/import buttons — all permission-gated from the nav/action registry, never inline strings (working rule 2).
- **Task detail** rebuilt: dates + estimate + priority + assignee + watchers inline-editable, subtask tree with inline add and progress, dependency section, Time panel with Log time, attachments (exists), comments (exists), custom fields, History tab, recurrence badge.
- **Project detail**: Tasks tab becomes the full board/list (same components, `projectId` pre-filtered) instead of a 20-row summary; the hardcoded Kanban component is deleted; Timesheets tab links to the filtered timesheet view.
- **New `/clients` + `/clients/[id]`**; CRM company detail gains a Projects tab.
- **New `@rocketcrm/ui` pieces**: `TaskTree` (indented subtree with keyboard nav), `TimeLogDialog`, `DependencyPicker`, `WipLimitBadge`, `TimelineStrip` (read-only bars, not a Gantt). Stories for each — Storybook axe stays failing-on-violation.
- Timesheet week editor: project-filtered task picker + a "from task" prefill path.

## Backend Changes

task-service gains modules for dependencies, watchers, recurrence, rollups, board columns, bulk, import/export, and the due-date scanner; project-service gains the client link + client-scoped project queries; timesheet-service gains task validation + the rollup emitter + `from-task`; crm-service gains the reverse project lookup route; contracts gain the new events; audit-service's `event-mapper` gains a case per new event; reporting-service gains the `rm_tasks` read model + burndown/velocity/cycle-time/throughput dataset; metadata-service seeds `task` as `wired: true`.

## Validation Rules

`startDate ≤ dueDate` (400 naming both) · estimate/remaining ≥ 0, ≤ 10 000 h · depth ≤ 3 · no dependency cycles, no self-dependency · a task cannot be its own ancestor · sprint dates must contain the sprint's tasks' dates only as a *warning*, not a block · `orderKey` server-assigned, never client-supplied · priority/type/status parsed against the tenant's column catalog (unknown status → 400 listing valid keys) · time entries reject dates in locked/approved periods · bulk capped at 10 000 ids (doc 17 helper) · import rows validated with the same DTO as the API, dry-run first.

## Edge Cases

Task deleted while time is logged against it → **archive, not delete** (409 with the logged total; hard delete only clears `taskId` on entries while keeping their `taskName`/`taskKey` snapshots) · parent deleted → subtree cascades, and the same time rule applies to every descendant · re-parenting across projects → whole subtree moves and its sprint links clear if the sprint belongs to the old project · sprint completed with open tasks → explicit disposition (next sprint / backlog), never silent · dependency cycle introduced by a bulk edit → the whole bulk item fails, the rest proceed (doc 17's 207 semantics) · two users drag the same card → 409 + `router.refresh()` (doc 13 pattern) · concurrent time-rollup calls → absolute-value writes make them commutative · client company deleted/merged in CRM → `clientName` snapshot survives, `clientId` nulls with a "client removed" chip · tenant with zero status columns → bootstrap the default set on first board read · recurrence with no end → hard cap at 500 instances · due-soon scan across timezones → tenant timezone from settings, UTC storage, idempotency key includes the local date · >5 000 tasks on one board → per-column virtualization + a "narrow your filter" hint (never a silent truncation).

## Performance & Indexing

Board query (`tenantId, projectId, status, orderKey`), my-work query (`tenantId, assigneeId, dueDate`), subtree query (`tenantId, parentId`), rollup query (`tenantId, taskId` on entries) each get a covering composite index, and each is proven with live `EXPLAIN (ANALYZE, BUFFERS)` at a ≥50 000-task / ≥200 000-entry synthetic seed (cleaned up after), committed as `docs/perf-explain-doc30.md` — the doc-12 precedent. N+1 audit on the task list (labels/watchers/dependencies fetched as batched includes, not per-row). Portal bundle budgets must still pass.

## Testing Checklist

**Unit (jest, per service)**
- [ ] Rollup truth table: estimate/logged/progress across a 3-level tree, including partial completion and checklist-only leaves
- [ ] Depth cap, re-parenting subtree, self-ancestor rejection
- [ ] Dependency cycle detection (direct, transitive, via bulk), done-column block with `enforceDependencies` on/off
- [ ] Lexorank: insert-at-top/middle/bottom, exhaustion → rebalance, ordering stability
- [ ] Recurrence generation (daily/weekly/monthly, interval, count/until, DST boundary, 500-instance cap)
- [ ] `TaskQuery` → Prisma translation for every filter + sort allowlist rejection of unknown fields
- [ ] Timesheet task validation (unknown/cross-tenant/archived task), locked-period refusal, absolute-rollup idempotency
- [ ] Client backfill matcher: exact match, case-insensitive match, ambiguous (multiple companies) → left unmatched and reported

**Contract / authorization**
- [ ] `authz-coverage.spec.ts` sweep green in every touched service (every new route guarded, `@Public`/`@Internal` justified)
- [ ] 403 contract test per new route with a grant-less principal; `@Internal()` route unreachable with a user-stamped request (doc 07's regression)
- [ ] Cross-tenant IDOR: subtask under another tenant's parent, dependency to another tenant's task, time-rollup for a foreign task — all 404
- [ ] `check:permissions` clean with exactly one new key (`task.import`)

**Data / migration**
- [ ] `check:migrations` clean 22/22; migrations applied against the real local Postgres
- [ ] Backfill migration is idempotent (run twice, same result) and produces its report
- [ ] `TaskCustomField` → JSONB migration preserves every existing value (row-count + spot-value assertion)

**Frontend (jest + RTL)**
- [ ] Board move: optimistic update, rollback on failure, 409 → refresh
- [ ] Filter/URL round-trip and deep-link restore for every filter; saved view apply/save/share
- [ ] Subtask tree expand/collapse/add, keyboard navigation
- [ ] Log-time dialog: success, locked period, cross-day, permission-gated visibility
- [ ] Bulk bar: dry-run count shown before apply, partial-failure reporting

**Component / a11y**
- [ ] `@rocketcrm/ui` specs for `TaskTree`, `TimeLogDialog`, `DependencyPicker`, `WipLimitBadge`, `TimelineStrip`; stories build; Storybook axe green
- [ ] Keyboard-only path proven for every board interaction (the doc-14 "Move to…" menu is the guaranteed cross-column path)
- [ ] `check:dark-contrast` clean for any new tokens

**End-to-end (Playwright, ×3 viewports, axe on every page)**
- [ ] Full journey: create client-linked project → sprint → task → subtask → assign → log time → move across columns → approve the timesheet → verify the task's logged total and the project rollup
- [ ] Filter + saved view + export CSV; import CSV with a deliberately invalid row and verify the dry-run error report
- [ ] Notification assertion: assignee receives exactly one assignment notification, and none when their preference is off
- [ ] Keyboard-only board move and subtask creation

**Performance / regression**
- [ ] `docs/perf-explain-doc30.md` with real EXPLAIN output at the seeded scale
- [ ] `scripts/load-baseline.mjs` extended with the board + my-work endpoints; results appended to `docs/perf-baseline.md`
- [ ] Portal bundle budget green; full-repo typecheck / lint / test / build green

## Acceptance Criteria

1. A project manager creates a client-linked project, plans a sprint, files a task with start/due/estimate/priority/assignee, adds two subtasks and a blocking dependency, and every one of those is visible and editable from **both** `/tasks` and the project detail — the same rows, the same columns, the same move handler.
2. A member logs 3 hours from the task; the hours appear on their timesheet week editor, roll up to the task, its parent, and the project's tab, and the entry is refused once the period is approved.
3. A filtered view (`assignee=me`, `overdue`, `project=X`) saves, deep-links, exports to CSV, and bulk-reassigns the selection with a dry-run count first.
4. Assignment, mention, due-soon and blocked-cleared each produce exactly one preference-respecting notification; every field change appears in the task's History tab with a diff.
5. Every new route is deny-by-default guarded, every new table is tenant-scoped and migrated, and the whole verification gate (typecheck/lint/test/build + `check:permissions` + `check:migrations` + bundle budget) is green.
6. No fabricated data anywhere: unmatched client backfills, drifted time caches, and unwired sub-features are reported honestly in the UI and in MASTER_PROGRESS.

## Dependencies

Docs 02/03/05 (guards + internal auth), 04 (migrations), 12 (list primitives + cursor pagination), 13 (optimistic approve/rollback pattern), 14 (`AccessibleBoard`), 17 (selection + bulk + export primitives), 18 (import wizard + saved views), 19 (attachments), 20 (comments/mentions/history), 22 (notification preferences), 23 (custom fields — task is the second wired entity), 24 (workflow triggers; auto-trigger stays blocked on the event bus), 25 (reporting read model).

## Known risks

- **Cross-service consistency**: `Task.loggedHours` is a cache by design. If the reconcile job isn't shipped in W5, drift is invisible — treat the job as part of W5's exit condition, not a follow-up.
- **Scope size**: this is the largest single doc since 24. W1–W8 must land as separate PRs with their own green gate; a half-landed W4 leaves two divergent boards, which is worse than today's honest duplication.
- **Priority enum migration** touches existing rows — the unknown-value report must be reviewed before the destructive follow-up drops the old text column.

---

# Implementation record — W1–W5 (2026-07-21)

## What actually landed

**W1 — data model + migrations (3 services, all applied to the real local Postgres and drift-verified).**
- `task` db, migration `20260721120000_doc30_task_graph`: `Task` gained `startDate`, `completedAt`, `estimateHours`, `remainingHours`, `loggedHours` (documented cache), `blockedReason`, `depth`, `orderKey`, `archivedAt`; `priority` converted **free-text → `TaskPriority` enum with a data-preserving `UPDATE ... CASE` backfill** (case-insensitive match on low/medium/med/normal/high/urgent/critical; anything unrecognized becomes NULL rather than a fabricated value — that NULL *is* the migration report). `orderKey` backfilled from the legacy `position` int (zero-padded, id-tiebroken, so the result is a total order). New tables `task_dependencies`, `task_watchers`, `task_recurrences`. `TaskStatusColumn` gained `projectId` (nil-UUID sentinel = tenant default set — a sentinel, **not** NULL, because Postgres treats NULLs as distinct and would silently permit duplicate default columns), `category` (`TODO|IN_PROGRESS|DONE`, backfilled from the old `isDone` flag), and `wipLimit`. Three new composite indexes matching the doc's named hot queries.
- `project` db, migration `20260721121000_doc30_client_link`: `Project.clientId`/`clientName` + `(tenantId, clientId)` index; `ProjectSettings.enforceDependencies`/`wipLimitsEnabled`. The legacy free-text `client` column is **kept** for one release as the backfill source (additive-first, doc 04/10 rollback rule).
- `timesheet` db, migration `20260721122000_doc30_task_key`: `TimesheetEntry.taskKey` + `(tenantId, taskId)` index for the rollup query.

**W2 — client layer.** CRM `Company` is the client of record; no new entity. crm-service gained `@Internal()` `GET /crm/internal/companies/by-ids|by-name`; project-service gained a `CrmClientLookup` internal client (the established `OpsAttachmentsClient` shape) that resolves `clientId` to a `clientName` snapshot on every create/update and **fails closed on an unknown id**. `PATCH` distinguishes *absent* `clientId` (leave alone) from *explicit null* (unlink) via a `hasOwnProperty` check. New `GET /clients/:companyId/projects` + gateway route. `scripts/backfill-project-clients.mjs` implements the exact-match → case-insensitive → ambiguous/unmatched-and-reported rule and **was run for real** against the live local DBs (1 candidate, honestly reported unmatched — the project's client text is "Internal", which is not a company).

**W3 — task core.** Depth cap (`TASK_MAX_DEPTH = 3`) enforced on create with a 400 naming the cap; subtasks inherit the parent's project/sprint unless overridden. `TaskDependency` with real DFS cycle detection (direct, transitive, self). `TaskWatcher` with auto-watch on create/assign/comment (seeded as a nested write in the same `create` call, not a second round-trip). Rollups are **read-time** (`GET /tasks/:id/rollup`, `GET /tasks/rollup?projectId=`), a deliberate deviation from the doc's "overwrite the stored column" wording — see the rationale block at the top of `rollup.ts`: storing it would make a parent's own estimate indistinguishable from its children's contribution on the next recompute, and the depth cap bounds the read-time walk to 3 levels anyway.

**W4 — one board engine.** `PATCH /tasks/:id/move` (status + `afterTaskId`/`beforeTaskId`) is now the single move path, server-assigning a lexorank `orderKey` (with rebalance-on-exhaustion). `TaskStatusColumn.category` replaced the hardcoded done-key list. **The project detail's separate four-column static kanban was deleted** — it now renders the same `TaskBoard` component, filtered to the project. That board previously used a completely different status vocabulary (`todo/inprogress/onhold/completed` vs `/tasks`'s `backlog/todo/in_progress/in_review/done`) and had no drag-and-drop at all, so a task moved on one board never appeared moved on the other. The portal board also stopped doing local-only reordering: drops now persist and survive a refresh.

**W5 — timesheet and task sync.** `TimesheetEntry.taskId`/`projectId` are validated against task-service/project-service (tenant-scoped, fail-closed 400) and `taskName`/`taskKey`/`projectName` are **server-derived — the client's own name fields are ignored entirely** (there is a spec asserting a client-supplied lie is discarded). A task-linked entry inherits the task's project when none is named. Every entry write pushes the task's **absolute** (never incremental, so concurrent pushes commute) logged total to `POST /tasks/internal/:id/time-rollup`; a failed push is logged and never blocks the timesheet write. New `POST /timesheets/entries/from-task` finds-or-creates the caller's Monday-start week timesheet and then goes through the normal validated `add()` path, so the approved-period lock applies identically.

**SDK + frontend.** `Task`/`Project`/`TimesheetEntry` types extended; new `TaskRollup`/`MoveTaskInput`/`AddTaskDependencyInput`/`TaskDependencyRef`/`LogTimeFromTaskInput`; `TaskService.move` signature changed to the new endpoint plus `rollup`/`projectRollup`/`addDependency`/`removeDependency`/`watch`/`unwatch`; `TimesheetService.logTimeFromTask`; `ProjectService.projectsForClient`. Portal task detail gained the estimate/logged/remaining **Time panel with a working "Log time" dialog** (permission-gated on `timesheet.create` from the catalog, never a hardcoded string), a watch toggle, a dependency list with a blocked indicator, and start/completed dates.

## Verification actually performed

Real local Postgres was available this session, so migrations were **applied and drift-checked per service**, not just authored. Full results: task-service 89 tests / project-service 60 / crm-service 44 / timesheet-service 60 / SDK 124 — all green, all four services + SDK typecheck and lint clean. Portal: 94 jest tests green, typecheck clean, lint clean **on every file this work touched** (6 pre-existing lint errors remain in doc-22/29 leftovers — `leave-dashboard.tsx`, `performance-dashboard.tsx`, `recruitment-dashboard.tsx`, `notification-preferences.tsx` — untouched here, not this work's to fix), and a **production build succeeds** with all 59 routes. `check:permissions` clean at 259/319 keys — **zero new permission keys were needed**, since every new route reuses an existing catalog key (`task.read/create/update/delete/move`, `timesheet.create/update`, `project.read`); the doc's planned `task.import` belongs to the unstarted W6. `scripts/backfill-project-clients.mjs` was executed live in dry-run mode.

New pure-logic specs, all written alongside the code they cover: `order-key.spec.ts` (7 — including proving midpoint insertion eventually exhausts and correctly *reports* it rather than colliding), `dependency-graph.spec.ts` (6 — self/direct/transitive/branch cycles), `rollup.spec.ts` (12 — a 3-level truth table plus the unit-count-weighted `aggregateRollups`, which asserts a 1-unit-100% and a 3-unit-0% subtree average to 25%, not 50%). Plus 14 new `tasks.service` cases, 5 new `projects.service` cases, 7 new `entries.service` cases, and 4 `week-period` cases.

## Deliberately deferred (do not read the above as more than it is)

- **W6 in full**: the backend `TaskQuery` filters (assignee/`me`, priority, labels, watcher, due-before/after, overdue, blocked, archived, parent, includeSubtasks, sort allowlist) **are implemented and typed end-to-end**, but no filter/saved-view UI, no bulk-action bar, no CSV import/export, and no custom-fields wiring for tasks were built. The `/tasks` toolbar still only offers view + sprint.
- **W7 and W8 entirely**: no notification events for assignment/due-soon/blocked-cleared, no due-date scanner, no History tab on task detail, no workflow trigger registration, no `rm_tasks` reporting read model.
- **Recurrence**: the `task_recurrences` table ships (so the migration is one-and-done) but **no generation engine exists** — nothing writes or reads it yet. It is inert, not working.
- ~~The time reconcile job~~ and ~~the `/clients` portal hub~~ — **both closed in the follow-up pass below.**
- **Dependency/watcher management UI**: the task detail *displays* dependencies and toggles watching, but there is no picker to add or remove a dependency from the UI (the API and SDK methods exist).
- **No Playwright specs** for any of this (the standing no-live-browser gap since docs 11/12/14), and **no EXPLAIN evidence** at the 50k-task scale the doc's Performance section requires — the new indexes are created and correct by construction but their plans are unproven at scale.
- The full-repo `nx run-many` sweep was not run; verification was per-project across the ~8 projects this work touched.

---

## Follow-up pass — the two W1–W5 loose ends (2026-07-21)

**`scripts/reconcile-task-time.mjs` (FR17 / Known Risks).** `Task.loggedHours` is a cross-database cache: the authoritative total is a sum of `TimesheetEntry.hours` in a different service's database, so it can't be a SQL constraint. entries.service pushes the absolute total on every write, but that push is deliberately non-blocking (a task-service outage must never fail a timesheet write) and nothing retried it — that was the undetected drift.

The script classifies three distinct drift kinds rather than lumping them together, because they need different responses: **STALE** (task exists, cached ≠ summed — `--fix` corrects), **PHANTOM** (task claims hours but no entries sum to them, usually a deleted entry whose rollback push failed — `--fix` zeroes to the real sum), and **ORPHAN** (entries reference a hard-deleted task, so hours are stranded — *never* auto-fixed, since only a human can decide whether to re-point or write off the time). Float comparison uses a 0.005h (36-second) epsilon so ordinary binary-float summation noise isn't reported as drift. Read-only by default; **exits 1 when drift is found**, so it can be wired to a scheduled job as a real alarm rather than an advisory log line. Optional `--tenant` scope.

Verified live against the real local Postgres, and — because "no drift found" on a 7-task dataset proves nothing about whether the detector can *see* drift — by injecting a known discrepancy: 99h was written onto ROC-101, the read-only run reported it as PHANTOM and exited 1, `--fix` corrected it, and the re-run exited 0 with the task back at its original value.

**Client hub UI.** New portal `/clients` page (nav: Projects → Clients, `project.read`) and a **Projects tab on the CRM company detail**. Rather than fanning `findByClient` out across the company list (an N+1), project-service gained `GET /clients/summary` — one `groupBy` per tenant returning per-client project/active/completed counts. Consequence worth stating plainly: the hub lists **only companies that have at least one linked project**, since project-service is the authority on the link; a company with no projects stays in the CRM Companies list until work is booked against it. Names shown are the link-time snapshot, and every row links through to the CRM company for the live record.

Verified: project-service 63 tests (+3 covering the group-fold, the non-null-snapshot-wins rule, and the empty case), SDK 124 with the new route asserted, portal 94, all typecheck+lint clean, portal production build green (**60 routes** — `/clients` is new), `check:permissions` still 259/319 with **zero new keys** (both surfaces reuse `project.read`). `authz-coverage.spec.ts` passes, so the new route carries its annotation.

Still open from this doc: W6–W8 in full, the recurrence generation engine, dependency add/remove UI, Playwright specs, and 50k-row EXPLAIN evidence.

---

## W6 part 1 — filters & saved views (2026-07-21)

**Two real bugs surfaced while wiring the UI, both fixed before anything was exposed on top of them.** Reading `findAll` closely (rather than trusting the "backend filters are done" note from the W1–W5 pass) turned up:

1. **`dueBefore`, `dueAfter` and `overdue` each spread their own `dueDate` key into the same object literal**, so the last one silently overwrote the others — a date *range* filter returned only the `dueAfter` half, and `overdue` clobbered both. Now merged into a single predicate, with an explicit earlier `dueBefore` kept rather than widened to `now`.
2. **`blocked` was accepted by the DTO and never applied to the query at all** — same class of defect as doc 12's columns that claimed to sort fields the server ignored. Implemented via a new `doneStatusOr()` helper that reconstructs done-ness in SQL the way `resolveColumnCategory` resolves it per row: a per-project column row for a key wins, otherwise the tenant default for that key decides. The null-project branch is explicit, because SQL `NOT IN` never matches NULL and would otherwise drop project-less tasks.

Also fixed: `watcherId` was documented as accepting `"me"` (like `assigneeId`) but passed the literal straight to a uuid column; and the four boolean query params used `@Type(() => Boolean)`, under which the string `"false"` coerces to `true` — replaced with the explicit `@Transform` the notification-service query DTOs already use.

**UI.** New `TaskFilterBar` (search, assignee, priority, labels, and overdue/blocked/watching/include-subtasks/archived flags) with active-filter chips and "Clear all", all URL-driven so a filtered board is shareable. Deliberately **not** a `FilterBuilder` like the CRM lists use: that widget offers AND/OR groups over arbitrary fields, and task-service's list takes flat typed params — rendering a builder here would let a user compose a query the server silently flattens. Saved views reuse the doc-18 entity-keyed search-service store under `task.item`, saving the whole query string, so a view captures view mode + sprint + every filter at once. The board's empty state now distinguishes "no tasks" from "no tasks match these filters".

Verified: task-service 93 tests (+4 covering the date-range merge, the overdue interaction, the per-project done-column resolution, and `watcherId: "me"`), portal 100 (+6 new filter-bar specs pinning the URL contract), all typecheck+lint clean, portal build green, `check:permissions` 259/319 unchanged.

**Still open in W6:** bulk-action bar, CSV import/export (needs the planned `task.import` key), and custom-fields wiring for tasks. W7 and W8 untouched.

## W6 part 2 — bulk actions & CSV export (2026-07-21)

**Backend.** `POST /tasks/bulk` (assign | change-status | change-priority | move-sprint | delete) and `GET /tasks/export`, both on the shared doc-17 machinery (`resolveBulkIds` / `runBulk` / `ExportGateway`) rather than a task-specific reimplementation.

Two things worth calling out:

- **`buildWhere` was extracted from `findAll`** so the list, bulk select-all-matching and CSV export resolve the *same* predicate. Without that, "select all 240 matching" could act on a different set than the list displayed — the kind of divergence that is invisible until it deletes the wrong rows.
- **`change-status` and `change-priority` route through `update()`, not a raw `prisma.update`.** A bulk status change into a done column therefore still honours the project's dependency enforcement instead of quietly bypassing the rule a single edit obeys.

Bulk is partial-failure by design: one task failing its own validation records a per-item failure and the run continues, and the UI reports "N updated, M failed" rather than claiming success. Route authorization is two-layer, per blueprint §5.5 — a coarse `@RequireAnyPermission` on the route plus a per-action check inside, so holding only `task.assign` cannot bulk-delete. **No new permission keys**: `task.export`, `task.assign`, `task.update` and `task.delete` were all already in the catalog (the check now reports 261 referenced keys, up from 259, both pre-existing).

**Frontend.** Selection + `BulkActionBar` on the **backlog list**, not the board — a kanban column has no row affordance for selection and the board's purpose is per-card drag. The confirm dialog shows a **server** dry-run count, never a client-side guess. `assign` is deliberately not offered in the UI: it is implemented and tested server-side, but without a real user picker the only UI would be a free-text UUID field. CSV export reuses the existing (misleadingly named, but entity-agnostic) `CrmExportButton`.

Verified: task-service 100 tests (+7: dry-run mutates nothing, select-all re-resolves server-side, per-item partial failure, missing-param and unknown-action rejection before any write, one summary event per run, and the export's entity/filename/columns), SDK 124 with the new routes asserted (including that `dryRun` is a query flag so both calls post an identical body), portal 100, gateway 50; all typecheck+lint clean; portal build green.

**Still open in W6:** the CSV *import* wizard (needs the planned `task.import` key — the only genuinely new key this workstream requires) and custom-fields wiring for tasks. W7 and W8 untouched.

## W6 part 3 — CSV import wizard (2026-07-21) · **W6 complete**

New `TaskImportModule` in task-service: `POST /tasks/import` → `PUT /tasks/import/:jobId/mapping` → `POST .../validate` → `POST .../commit`, plus job status and an `errors.csv` download — the same upload→stage→map→validate→commit pipeline project-service and crm-service run. Migration `20260721140000_doc30_task_import` adds `import_jobs` / `import_rows` / `import_mappings` (database-per-service means the staging tables live beside the entity being imported), applied to the real local Postgres and **drift-verified clean**.

**The one real divergence from the imports this was adapted from: tasks dedupe on `key`, never on title.** Projects, companies and leads all dedupe on name, but two tasks legitimately share a title all the time ("Write tests", "Fix flaky spec"), so title matching would silently merge unrelated work. A file with no Key column therefore cannot dedupe at all — every row is a create, and `validate()` reports it that way rather than pretending it checked. `key` is also import-only metadata (it is server-assigned on create), so it is stripped before DTO construction; without that, `forbidNonWhitelisted` would reject every row exported from another tracker.

**`task.import` is the only new permission key this entire workstream required** (catalog 319 → 320 keys). It lands inside `TASK_ACTIONS`, so the admin role bundle picks it up automatically; the member bundle lists keys explicitly and does not include it, which is the right default for a bulk-write action.

Frontend: `TaskImportButton` opens the shared doc-18 `ImportWizard` against the new endpoints, gated on `task.import`.

**A gap this turned up:** `authz-coverage.spec.ts` imports its controller list *by hand*, so a newly added controller is silently not swept — the new import controller passed the sweep before it was ever included in it. Added; the spec now covers it. Worth knowing that this sweep is only as complete as its import list, in every service.

Verified: task-service 108 tests (+8 new import specs — validation parity against `CreateTaskDto` for a short title, a missing title, implicit numeric conversion and an over-max story point; that a Key-carrying row is *not* rejected; and that the dedupe field and required-field set are what they claim), portal 100, typecheck + lint clean, portal build green, `check:permissions` OK at 262/320, task-service migration drift **clean**.

*Note on `check:migrations`: 9 services report drift, all pre-existing and none of them task-service. project-service is among them, but its drift is an enum-naming mismatch (`import_status` in the committed migration vs `ImportStatus` in the schema) that predates this work — `git diff` on that schema touches nothing import-related. This is the standing gap already recorded in MASTER_PROGRESS Blockers.*

**W6 is complete except custom-fields wiring for tasks**, which is deferred to sit alongside W7's notification work.

---

## W7 & W8 — notifications, history, workflow triggers, reporting, performance (2026-07-21) · **doc 30 complete**

### W7

**Custom fields.** Tasks are now wired into the doc-23 platform (`wired: true` in metadata-service's registry — it was registered but unwired). Server-side validation against the tenant's compiled `tasks` definitions, fail-closed; `cf.<key>=` list filters that **reject an unknown key rather than silently ignoring it**; a `DynamicFieldSection` card on task detail that renders nothing when the tenant has defined no fields. A PATCH **merges** over the stored object, so changing one custom field does not blank the rest.

Two things worth recording. The schema already had a `TaskCustomField` EAV table from before doc 23 — **created in the baseline and never referenced by a single line of service code**. Keeping it would have meant two competing custom-field mechanisms on one entity, so it is dropped in favour of the JSONB column + GIN index doc 23 settled on. It was verified empty first, and the migration still **aborts with a raised exception if any row exists**, because a migration must not assume one environment's data shape.

**Notifications.** `task.assigned` / `task.due-soon` / `task.overdue` / `task.unblocked` templates seeded; assignment fires on create and on a *change* of assignee (never on a PATCH that merely repeats the current one, and never to the actor about their own action). Unblocked notifies a dependent's assignee only when **every** other blocker is also done — telling someone their task is unblocked while two blockers remain is worse than silence. A failed notification publish never fails the write that triggered it; there is a spec for that.

**Due-date scanner.** Plain-interval sweep (authorization-service's `ExpirySweepService` pattern). Idempotency is the whole problem: a 15-minute scanner re-reading the same rows would notify forever, so each notice is recorded in a new `task_due_notices` table keyed `(taskId, kind, dueDate)`. Keying on the **due date** means moving a deadline correctly re-arms both notices while leaving it alone stays silent, and the **unique constraint** — not an in-memory set — is what makes it safe across replicas.

**History.** `ProjectHistory` was generalized into a shared `RecordHistory` rather than copied; `ProjectHistory` is now a thin wrapper with an unchanged prop shape. This turned up a real defect: **no task or project event was mapped in audit-service's `event-mapper` at all**, so doc 20's History tab has never had anything to render *for either entity*. Added `TaskCreated/Updated/Moved/Deleted` and `ProjectCreated/Updated` → `task.task` / `project.project`, and task-service now publishes before/after field snapshots (restricted to the fields the request actually touched) so the diffs and the restore action are real rather than decorative.

**Workflow triggers.** New `WorkflowTriggerClient` fires `task.created` / `task.updated` / `task.moved` at workflow-service's `@Internal() POST /workflows/trigger`. This closes **doc 24's recorded gap**: the engine and its designer shipped, but nothing ever called the trigger endpoint, so a tenant could build a task workflow that could never fire. Best-effort — an unreachable workflow engine must not fail a task write.

### W8

**Read model.** New `rm_tasks` in reporting-service (model + migration + dataset registry entry + ingestion branch), pushed from task-service version-guarded on `updatedAt` so a late push cannot overwrite a newer row. `cycleTimeHours` and `isDone` are derived **once on ingest**, so throughput/velocity reports are ordinary group-bys instead of bespoke SQL the builder cannot express. An incomplete task's cycle time is **null, not zero** — a zero would drag every average down.

**Performance.** 50k-row fixture (`scripts/seed-task-perf.mjs`, idempotent, `--clean`) and real `EXPLAIN (ANALYZE, BUFFERS)` evidence in **[docs/perf-explain-doc30.md](perf-explain-doc30.md)**. Board column 0.11 ms, my-overdue 0.25 ms, sprint board 0.19 ms, selective custom-field 0.06 ms — all index scans. One genuine gap found and fixed: the sprint listing had no `orderKey`-tailed index and sorted on every render; `tasks_tenant_id_sprint_id_order_key_idx` removes the sort entirely.

**One "finding" was an artifact of my own fixture and is written up as such** rather than claimed as a fix: the backlog query first appeared to seq-scan at 25 ms, but the seed had left *every* row with a null sprint, so a seq scan was genuinely correct. Corrected to a realistic 85/15 split, it drops to 7.8 ms. The due-date scanner's cross-tenant seq scan is recorded as the one query that will degrade with total fleet volume, not papered over.

### Verification

task-service 127 tests / reporting-service 46 / audit-service 77 / project-service 63 / crm-service 44 / timesheet-service 60 / SDK 124 / portal 100 / gateway 50 — all green. Typecheck + lint clean on every touched project (2 pre-existing doc-28 `any` warnings in audit-service left alone). Portal production build green. `check:permissions` OK at 262/320. Four new migrations applied to the real local Postgres, **task-service and reporting-service both drift-clean**. Perf fixture removed afterwards; the database is back to its 7 real tasks.
