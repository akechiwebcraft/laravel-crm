# 18 — Import Wizard & Saved Views

**Phase:** 3 · **Blueprint epics:** G4, G5 · **Completion status:** ✅ Complete 2026-07-13

## Objective
Make migration *into* AKechi CRM possible (table stakes vs Zoho/Salesforce: CSV/Excel import with mapping, validation, dry-run) and let users persist and share filter configurations as saved views.

## Scope
- In: ImportWizard component; import pipeline for CRM (leads/contacts/companies), employees, projects; `saved_views` for all list pages.
- Out: recurring/scheduled imports; API-based migration connectors (marketplace, Phase 5).

## Functional Requirements
1. Import: upload CSV/XLSX → auto-detected + manual column mapping (required/optional fields, sample preview) → validation pass with per-row errors downloadable → dry-run summary (creates/updates/skips) → commit → completion report + notification. Dedupe key per entity (email for contacts/leads, name+domain for companies, employee email).
2. Saved views: any list's current state (filters + sort + columns + density + page size) can be saved, named, listed in a view switcher, set as personal default, and optionally shared tenant-wide (`shared` flag; editing shared views needs the module's `manage` permission).
3. Imports are resumable-safe: a failed commit can be retried without duplicating committed rows (idempotency via import-row hash).
4. **Advanced filters (blueprint §4/§8-6):** a `FilterBuilder` component (`@rocketcrm/ui`) lets users compose AND/OR condition groups (field/operator/value, custom fields included once doc 23 lands) on list pages; the built filter serializes into the doc-12 URL convention and is therefore saveable/shareable as a view like any other list state.
5. **Search typeahead (blueprint §7):** `GET /search/suggest?q=` powers Cmd-K and list search boxes with debounced, permission-trimmed (doc 03) suggestions across entities; recent searches stored per user in search-service.

## Technical Design
- Import pipeline in each target service: `import_jobs` + `import_rows` (staging tables) — parse at BFF-edge? No: upload goes to the service (multipart, 10MB cap; XLSX parsed with a streaming parser), rows staged, validated with the same DTO validation as the single-create path (one validation source of truth), committed in batches of 500 in a transaction per batch.
- Wizard UI (`@rocketcrm/ui` `ImportWizard`): stepper (Upload → Map → Validate → Review → Done), mapping persistence per tenant+entity ("remember this mapping").
- Saved views: single `saved_views` table — decision: owner service = **search-service** (it's already the cross-entity utility service) with key `(tenantId, userId nullable-if-shared, entity, name)`; SDK + a `useSavedViews` hook reading/writing; the switcher composes with doc 12's URL-state convention (applying a view = navigating to its URL params).
- Guards: `<module>.<res>.import` (catalog has `project.import`; seed missing ones), `search.save` for views.

## Database Changes
Per import-target service: `import_jobs`, `import_rows`; search-service: `saved_views`. Migrations via doc 04.

## API Endpoints
`POST /<entity>/import` (multipart) · `PUT /import/:jobId/mapping` · `POST /import/:jobId/validate|commit` · `GET /import/:jobId` (+ `/errors.csv`) · saved views CRUD `GET/POST/PUT/DELETE /search/views?entity=` · `GET /search/suggest?q=` + `GET/DELETE /search/recent` · list endpoints accept the serialized AND/OR filter param (validated server-side against allowlisted fields/operators).

## Frontend Changes
ImportWizard + per-module import buttons (CRM lists, employees, projects); SavedViewSwitcher in list toolbars; "save current view" dialog.

## Backend Changes
Import modules ×3 services (shared helper in `@rocketcrm/common` for staging/validation/batch-commit); saved-views module in search-service.

## Validation Rules
Same field validation as single-entity DTOs; file type/size caps; mapping must cover required fields before Validate unlocks; view names unique per user+entity.

## Edge Cases
Header-only/empty files; encodings (UTF-8/BOM/latin-1 sniff); duplicate rows *within* the file (first wins, rest reported); dedupe against existing records (update vs skip — user picks strategy in Review); import cancelled mid-commit (staged rows keep state; retry resumes); shared view referencing a filter value the viewer can't see (view applies; results are permission-scoped anyway).

## Testing Checklist
- [x] Parser specs: CSV/XLSX, encodings, 10k-row file (`packages/common/src/import/import.spec.ts`)
- [x] Validation parity spec: import row vs single-create DTO produce identical errors (`services/crm-service/src/modules/import/import.service.spec.ts`, `contact-company-import.spec.ts`)
- [x] Idempotent-commit spec (retry after simulated batch failure) (`services/crm-service/src/modules/import/import.service.spec.ts`)
- [x] Saved-views CRUD + shared-permission specs (`services/search-service/src/modules/views/views.service.spec.ts`)
- [x] Playwright: full import journey with an intentionally dirty file; save/apply/share a view (`e2e/specs/portal-lead-import-views.spec.ts`)

## Acceptance Criteria
A 5k-row Zoho lead export imports with a mapping UI, produces a per-row error report for the dirty 3%, commits the clean 97% exactly once, and the team lead shares a "Hot leads this quarter" view the whole tenant sees.

## Dependencies
Docs 04, 12 (URL state), 17 (list toolbar patterns). Notification on completion uses existing pipeline.
