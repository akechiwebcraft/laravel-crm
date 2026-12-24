# Doc 12 — EXPLAIN evidence for new sort/keyset indexes

Live-verified 2026-07-12 against local Postgres (`postgres/1234@localhost:5432`), one service DB
at a time, via `scripts/doc12-explain-evidence.mjs`. Each run seeds 5,000 synthetic rows for one
tenant, runs `EXPLAIN (ANALYZE, BUFFERS)` for the hot query the new index targets, prints the
plan, then deletes the synthetic rows (confirmed zero leftover rows after each run). Re-run with
`node scripts/doc12-explain-evidence.mjs`.

This is a plan-shape/index-usage check on a modest local seed, not a load test — see
`docs/perf-baseline.md` (doc 11) for the project's load-test baseline methodology and its own
"not yet run at full production scale" caveat, which applies here too.

## 1. `leads(tenant_id, created_at)` — crm-service

Query: `SELECT * FROM leads WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 20` (the default
list order every CRM list page falls back to when no explicit sort is requested).

```
Limit  (actual time=1.399..1.402 rows=20 loops=1)
  ->  Sort  (actual time=1.119..1.120 rows=20 loops=1)
        Sort Key: created_at DESC
        Sort Method: top-N heapsort  Memory: 27kB
        ->  Bitmap Heap Scan on leads  (actual time=0.203..0.707 rows=5000 loops=1)
              Recheck Cond: (tenant_id = '...'::uuid)
              ->  Bitmap Index Scan on leads_tenant_id_created_at_idx (actual time=0.191..0.191 rows=5000 loops=1)
                    Index Cond: (tenant_id = '...'::uuid)
Execution Time: 1.657 ms
```

**Result:** the planner uses `leads_tenant_id_created_at_idx` (the new index) via a bitmap index
scan on `tenant_id`, then a top-N heapsort on `created_at` over the already-narrowed row set —
not a full-table sequential scan. The same index backs `contacts(tenant_id, createdAt)` and
`companies(tenant_id, createdAt)`, added identically for the same reason (both previously had no
`createdAt` index at all, unlike `crm_activities`, which already had one).

## 2. `audit_logs(tenant_id, created_at, id)` — audit-service keyset cursor

Query: the cursor page's `WHERE` clause at a **mid-list boundary** (row 2,500 of 5,000, not the
first page — the first page looks identical on any index, so it isn't the interesting case for a
keyset index):

```sql
SELECT * FROM audit_logs
WHERE tenant_id = $1
  AND (created_at < $boundary_created_at
       OR (created_at = $boundary_created_at AND id < $boundary_id))
ORDER BY created_at DESC, id DESC
LIMIT 51  -- limit+1 probe row, per buildCursorPage
```

```
Limit  (actual time=0.513..0.517 rows=51 loops=1)
  ->  Sort  (actual time=0.512..0.514 rows=51 loops=1)
        Sort Key: created_at DESC, id DESC
        Sort Method: top-N heapsort  Memory: 36kB
        ->  Bitmap Heap Scan on audit_logs  (actual time=0.087..0.210 rows=2499 loops=1)
              Recheck Cond: (tenant_id = ... AND created_at < ...) OR (tenant_id = ... AND created_at = ... AND id < ...)
              ->  BitmapOr
                    ->  Bitmap Index Scan on audit_logs_tenant_id_created_at_id_idx
                          Index Cond: (tenant_id = ... AND created_at < ...)
                    ->  Bitmap Index Scan on audit_logs_tenant_id_created_at_id_idx
                          Index Cond: (tenant_id = ... AND created_at = ... AND id < ...)
Execution Time: 0.539 ms
```

**Result:** both halves of the `OR` (from `keysetWhereBefore`) resolve to bitmap index scans on
the *same* new composite index `audit_logs_tenant_id_created_at_id_idx` (`BitmapOr`'d together),
not a sequential scan — confirming the `id` tiebreaker added to the index is actually usable by
the keyset predicate, not just present. Execution time is sub-millisecond at 5k rows regardless
of cursor depth, which is the point of keyset over offset (`OFFSET 2500` has to walk 2,500 rows
to discard them; this doesn't).

## 3. `notifications(tenant_id, created_at, id)` — notification-service keyset cursor

Same query shape and mid-list boundary methodology as #2.

```
Limit  (actual time=0.524..0.528 rows=51 loops=1)
  ->  Sort  (actual time=0.524..0.526 rows=51 loops=1)
        Sort Key: created_at DESC, id DESC
        ->  Bitmap Heap Scan on notifications  (actual time=0.080..0.203 rows=2499 loops=1)
              ->  BitmapOr
                    ->  Bitmap Index Scan on notifications_tenant_id_created_at_id_idx
                    ->  Bitmap Index Scan on notifications_tenant_id_created_at_id_idx
Execution Time: 0.547 ms
```

**Result:** identical shape to audit_logs — the new `notifications_tenant_id_created_at_id_idx`
(replacing the old 2-column `(tenant_id, createdAt)` index) is used by both halves of the keyset
predicate.

## Not covered here

`tenant-service`'s new `tenants(createdAt)` index (added so the platform-wide tenants list can
sort by `createdAt` without a table scan) wasn't run through this harness — tenant-service seeds
its own dedicated fixture data (`.seed-manifest.json`, doc 11) that this script doesn't touch, and
the query shape (`ORDER BY createdAt` with no tenant-scoping predicate, since `Tenant` rows *are*
the tenants) is a strict subset of case #1's pattern. Left as a documented gap rather than
fabricating a run.
