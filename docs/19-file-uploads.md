# 19 — File Uploads & Attachments

**Phase:** 3 · **Blueprint epics:** H1, H2 · **Completion status:** ✅ 2026-07-14 (see MASTER_PROGRESS.md for the full changelog entry, including honest deferrals: live MinIO/Azure verification, help-ticket detail UI, Playwright)

## Objective
Turn the read-only attachment lists into a real file platform: ops-service already models storage buckets/objects but no upload path exists from any UI. Build the storage adapter (Azure Blob primary, S3-compatible/local fallback per hosting policy), upload APIs, AV scanning hook, and the FileUpload component wired into projects, tasks, tickets, and CRM.

## Scope
- In: ops-service upload/download; storage drivers; `attachments` polymorphic linking; FileUpload UI; quota basics.
- Out: document management module (folders/versioning/e-sign — Phase 5 candidates), rich-media processing.

## Functional Requirements
1. Users with `<module>.<res>.upload` attach files (drag-drop or picker) to projects, tasks, tickets, leads/contacts/companies; list/download with `read`; delete own uploads or with module `manage`.
2. Files stream to storage via the service (never through the BFF into memory); downloads use short-lived signed URLs.
3. Uploads are quarantined until AV scan passes (`pending → clean|infected`); infected files are undownloadable + reported.
4. Per-tenant storage quota (from tenant settings/license) enforced at upload with a clear error.
5. Type/size policy: default 25MB, extension+MIME allowlist, images/PDF/office docs; configurable per tenant.

## Technical Design
- **Storage adapter** in ops-service: `STORAGE_DRIVER=azure-blob|s3|local` (hosting-policy rule D9) — `azure-blob` via SDK *inside the adapter only*, `s3` covers R2/MinIO, `local` disk for dev/compose. Signed URL semantics per driver (SAS / presigned / HMAC-signed local route).
- Upload flow: client → `POST /storage/objects` (multipart, streamed) → object stored `pending` → scan (ClamAV container in compose/K8s; Azure Defender optional primary) → status webhook/poll → `clean`.
- `attachments` table (ops db): `entityType`, `entityId`, `tenantId`, `objectId`, `uploadedBy` — services don't own attachment rows; they query ops by entity ref (keeps DB-per-service intact). Business services expose `GET /<entity>/:id/attachments` proxying ops with their own guard, so permission context stays module-local.
- UI: `FileUpload` (`@rocketcrm/ui`): drag-drop, multi-file, progress, scan-status chips, error states; `AttachmentList` with download/delete.

## Database Changes
ops db: `attachments`, `file_scan_results`, quota counters on bucket/tenant. Migrations via doc 04.

## API Endpoints
`POST /storage/objects` (multipart) · `GET /storage/objects/:id/download-url` · `DELETE /storage/objects/:id` · `GET /storage/tenants/:id/usage` · per-module `GET/POST /<entity>/:id/attachments` · scan callback (internal-auth, doc 05).

## Frontend Changes
FileUpload + AttachmentList components (+ stories/axe); attachment tabs/sections on project, task, ticket, CRM detail pages; quota indicator in tenant settings.

## Backend Changes
ops-service upload/scan/quota modules + adapter; four business services' attachment proxy endpoints + guards; audit events (`file.uploaded/deleted/infected`); notification on infected upload.

## Validation Rules
MIME sniffed server-side (not trusted from client); filename sanitized (no path separators, length cap); quota check pre-stream (Content-Length) + post-stream (actual).

## Edge Cases
Scan service down → uploads stay `pending` (downloadable = never), surfaced honestly, alert fires; duplicate filenames (object key = UUID, display name separate); orphaned objects on entity delete (async cleanup job by entity ref); huge Content-Length lie (hard stream cap kills at limit); signed-URL leakage (short TTL 5m, single-entity scope).

## Testing Checklist
- [x] Adapter contract tests: `local` driver against a real filesystem (write/sign/verify/reject-expired/reject-tampered/delete); `s3` driver against a mocked `@aws-sdk/client-s3` (real code path, no live MinIO reachable in this session — Docker engine wasn't running); `azure-blob` driver implemented for real against the documented SDK, zero live test (no Azure credentials available). Not all three ran against a live backend in one session — honest partial per the checklist's own ask.
- [x] Upload/scan/quarantine lifecycle specs incl. EICAR test file — via a hand-built fake `clamd` TCP server implementing the real INSTREAM wire protocol (length-prefixed chunks, `stream: OK`/`FOUND` replies), fed the real EICAR test string; no live ClamAV daemon in this session, so this proves the protocol client, not a live signature-engine detection.
- [x] Quota enforcement + usage endpoint specs (`GET /storage/tenants/:id/usage`)
- [x] Per-module guard specs (`project.upload`, `task.upload`, `help.upload`, `crm.lead/contact/company.upload`) — authz-coverage sweep extended in ops/project/task/help/crm-service
- [ ] Playwright: attach → scan-clean → download on a project; infected path shows honest state — not authored this session (no live browser available, matching docs 11/12/14's handling of the same constraint)

## Acceptance Criteria
A user drags a PDF onto a ticket, sees scan-then-clean, a teammate downloads it via a signed URL; an EICAR file is quarantined and audited; switching `STORAGE_DRIVER` between azure-blob and MinIO passes the same contract suite.

## Dependencies
Docs 03/05 (guards + internal auth), 04. Unblocks doc 17's async-export storage and doc 20's rich content.
