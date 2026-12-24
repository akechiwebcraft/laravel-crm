# Doc 30 W8 — task query plans at 50k rows

Measured against the **real local Postgres** (`task` database), not a synthetic
harness, following the same method as `docs/perf-explain-doc12.md`.

**Fixture:** `node scripts/seed-task-perf.mjs --count 50000` — 50,000 tasks in a
dedicated perf tenant (`…0000aaaa0001`), spread across 20 projects, 5 statuses,
4 priorities, 200 assignees, due dates ±90 days, and (after the correction
described below) 12 sprints holding ~85% of the rows. `ANALYZE tasks` before
each run. Idempotent and removable: `--clean`.

## Results

| Query | Plan | Time |
|---|---|---|
| Board column page (`tenant + project + status`, lexorank order) | Index Scan `tasks_tenant_id_project_id_status_order_key_idx` | **0.11 ms** |
| My overdue work (`tenant + assignee + due`) | Index Scan `tasks_tenant_id_assignee_id_due_date_idx` | **0.25 ms** |
| Sprint board listing (one sprint, ordered) | Index Scan `tasks_tenant_id_sprint_id_order_key_idx`, **no sort** | **0.19 ms** |
| Backlog listing (`sprint_id IS NULL`, ordered) | Bitmap Index Scan + top-N heapsort over 7.4k rows | **7.8 ms** |
| Custom-field filter, selective value | Bitmap Index Scan `tasks_custom_fields_idx` (GIN) | **0.06 ms** |
| Custom-field filter, low-selectivity value | Seq Scan (planner's choice) | 0.07 ms |
| Due-date scanner sweep (cross-tenant) | Seq Scan, early-exit under `LIMIT` | 0.28 ms |

## What this actually found

**A new index was warranted, and it is measurably doing work.** The sprint board
listing had no covering index: `(tenantId, sprintId)` existed but not the
`orderKey` tail, so every render sorted. `tasks_tenant_id_sprint_id_order_key_idx`
(migration `20260721180000_doc30_backlog_index`) turns it into an ordered index
scan — **the sort disappears entirely**, 0.19 ms.

**One "finding" was an artifact of my own fixture, and is recorded as such
rather than claimed as a fix.** The first run showed the backlog query
seq-scanning at 25 ms, and adding the index did not help. The reason was the
seed, not the schema: it left *every* row with a null sprint, so `sprint_id IS
NULL` matched all 50,000 rows and a seq scan was genuinely the cheaper plan. Once
the fixture was corrected to a realistic 85/15 split, the same query dropped to
7.8 ms and the new index started being chosen for the sprint case. A performance
number is only as honest as the data shape it was measured on.

**The GIN index is real but conditional.** On a selective custom-field value
(20 of 50,000 rows) the planner uses `tasks_custom_fields_idx` — 0.06 ms, 3
buffers. On a value matching a third of the table it correctly prefers a seq
scan; even with `enable_seqscan = off` it picks a different b-tree rather than
the GIN. That is right, not a defect: an index that matches 33% of rows costs
more than reading them. The index exists for the case it helps.

**The due-date scanner is a deliberate seq scan.** It sweeps *across* tenants, so
no tenant-prefixed index applies. It early-exits under `LIMIT` and runs every 15
minutes, so this is acceptable today — but it is the one query here that would
degrade linearly with total task volume, and is the first thing to revisit if
the fleet grows past a few million tasks. Recorded rather than papered over.

## Reproducing

```bash
node scripts/seed-task-perf.mjs --count 50000   # seed (idempotent)
# … run the EXPLAIN (ANALYZE, BUFFERS) statements above …
node scripts/seed-task-perf.mjs --clean         # remove the perf tenant
```
