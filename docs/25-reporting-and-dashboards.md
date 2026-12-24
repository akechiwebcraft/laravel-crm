# 25 — Reporting Engine & Custom Dashboards

**Phase:** 4 · **Blueprint epics:** I3, I4 · **Completion status:** ⬜ Not started

## Objective
Replace client-computed tab summaries with a real reporting capability: report builder (entity + columns + filters + grouping + export + schedule) over event-fed read models, plus user-configurable dashboards.

## Scope
- In: new `reporting-service` + read models; report builder v1; scheduled delivery; dashboard/widget framework in the portal.
- Out: cross-entity joins beyond curated relations (v1 = per-entity + curated pairs like deals-with-owner), pivot tables, BI-tool embedding.

## Functional Requirements
1. Users with `reporting.report.create` (seed group) build reports: pick an entity dataset → columns (native + custom fields) → filters (doc 12 conventions) → group-by with count/sum/avg → sort → run (paginated) → export CSV (doc 17 path).
2. Reports save/share like saved views (personal/tenant-shared); scheduling: daily/weekly/monthly → email via notification-service with CSV attached (or link when large, via doc 19 storage).
3. Dashboards: users arrange widgets (report-backed chart/table/stat-tile, plus the existing curated widgets) on a grid; per-role default dashboards configurable by admins; every widget declares a permission (§5.5) and renders only when granted.
4. Data freshness is honest: each dataset shows "as of" lag; the sampled-MRR pattern is dead (doc 15 killed the worst case; this generalizes).

## Technical Design
- **reporting-service** (port 3025): consumes contract events into denormalized per-tenant read tables (`rm_deals`, `rm_timesheets`, …) — same pattern as search-service's index, so the ingestion approach is proven in this codebase; backfill jobs per dataset; lag tracked per consumer.
- Query layer: report definition JSON → safe SQL builder (allowlisted columns/operators/aggregates only — never raw SQL from clients); statement timeout + row caps; heavy runs queued via BullMQ.
- Datasets registered per entity with column metadata (native from contracts; custom fields via metadata-service definitions, doc 23).
- Dashboards: `dashboards`/`dashboard_widgets` (reporting db); portal grid (CSS grid + drag with doc 14's AccessibleBoard sensors); widget types: stat, bar/line/donut (ChartContainer/recharts per the standardization rule), table (top-N).
- Scheduling: repeatable BullMQ jobs; delivery through notification templates.

## Database Changes
reporting db: read-model tables per dataset, `report_definitions`, `report_schedules`, `report_runs`, `dashboards`, `dashboard_widgets`. Via doc 04.

## API Endpoints
`GET /reporting/datasets` (+ columns) · report CRUD `POST/GET/PUT/DELETE /reporting/reports` · `POST /reporting/reports/:id/run` (+ run status/result pages) · schedule CRUD · dashboard CRUD + widget layout PUT.

## Frontend Changes
Portal Reports section (builder: dataset→columns→filters→group→preview; runs list; schedule dialog) + Dashboards: edit mode on the existing dashboard page (add/move/resize/remove widgets, reset-to-default), admin default-dashboard editor. dataviz conventions: consistent palette/legends via ChartContainer.

## Backend Changes
New service + wiring; event consumers + backfills; guard annotations; export/storage/notification integrations.

## Validation Rules
Definition schema validated (columns exist in dataset, operator/type compatibility); group-by limit 2; schedule minimum interval daily; widget count cap per dashboard (24).

## Edge Cases
Event replay/backfill idempotency (upsert by entity id + version); permission-trimmed datasets (a user without `employee.read` can't build on the employees dataset — dataset list is permission-filtered and run-time re-checked); tenant with huge cardinality group-by (top-1000 + "other" bucket); deleted report referenced by a widget (widget shows honest missing-state); custom-field archived after use in a report (column renders with archived badge, still queryable).

## Testing Checklist
- [ ] SQL-builder specs: allowlist enforcement, injection corpus, timeout/caps
- [ ] Ingestion specs: idempotent upsert, lag tracking, backfill
- [ ] Schedule → email with CSV attachment e2e (staging)
- [ ] Dashboard grid specs: permission-gated render, layout persistence
- [ ] Playwright: build "Deals by stage this quarter", run, export, schedule, pin as widget

## Acceptance Criteria
A sales manager self-serves the quarterly pipeline report, schedules it weekly to their inbox, and pins it to their dashboard — no engineer involved; report queries cannot touch data the runner can't read; freshness lag is visible.

## Dependencies
Docs 03/04/05, 12 (filter conventions), 17 (export path), 19 (large-file delivery), 23 (custom-field columns). Contracts event-completeness pass shared with doc 24 — coordinate.
