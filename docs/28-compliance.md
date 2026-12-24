# 28 — Compliance (GDPR / SOC 2 Readiness)

**Phase:** 5 (Suite expansion) · **Blueprint epics:** K1–K5 · **Completion status:** ✅ 2026-07-15

## Objective
Operationalize compliance: retention policies, GDPR data-subject request (DSR) flows, consent records, audit tamper-evidence, and SOC 2 evidence automation — flowing through the audit service that already exists. The admin Compliance Center stub finally gets its backend.

## Scope
- In: retention engine, DSR export/erasure, consent, audit hash-chaining + export, access-review reports, Compliance Center UI.
- Out: certification itself (organizational), regional data residency (multi-region, out of scope until Phase 5+ infra).

## Functional Requirements
1. **Retention:** per-tenant policies (audit logs, PII categories, files, notifications) with legal-hold override; enforcement jobs delete/anonymize past-retention data and log what they did.
2. **DSR:** intake (subject email + verification) → identify data across services → export bundle (JSON+CSV via storage, doc 19) → erasure with per-service anonymization (audit immutability preserved via crypto-shredding or field tombstones — decide per store) → evidence trail; 30-day SLA timers (workflow-service, doc 24).
3. **Consent:** records for marketing-site lead capture + customer-portal terms (version, timestamp, source); queryable.
4. **Audit integrity:** hash-chained audit entries (each entry carries prev-hash; periodic anchor checkpoints), verification job + `audit.log.export` bundles for auditors.
5. **Access reviews:** quarterly report — who holds which roles/overrides per tenant (doc 06 data), delivered to owners for attestation; attestation recorded.
6. Compliance Center (admin) goes live: policy editor, DSR queue, holds, verification status, attestation tracking.

## Technical Design
- New `compliance` module — decision: extend **audit-service** (it owns the evidence domain) rather than a new service; DSR orchestration calls each service's new `POST /<service>/privacy/export|erase` internal endpoints (internal auth, doc 05) — each service owns *how* to export/erase its data (DB-per-service respected), compliance owns the workflow + evidence.
- Erasure vs audit immutability: PII fields in audit payloads encrypted per-subject with a subject key; erasure = destroy the key (crypto-shredding); diffs remain structurally intact.
- Retention jobs: BullMQ scheduled per policy; dry-run mode produces a report before first live run per tenant.
- Hash chain: `hash = sha256(prevHash + canonical(entry))` computed at ingest; daily checkpoint hashes stored separately (and optionally in the tenant's export).

## Database Changes
audit db: `data_retention_policies`, `legal_holds`, `dsr_requests` (+steps), `consent_records`, `attestations`, hash columns on audit entries (backfill migration computes the chain once). Via doc 04.

## API Endpoints
Policy CRUD · `POST /compliance/dsr` + status/step endpoints · per-service `privacy/export|erase` (internal) · `GET /audit/verify?from=&to=` · consent write (public-safe for marketing) + query · attestation endpoints.

## Frontend Changes
Admin Compliance Center: replaces the honest stub — policies, DSR queue with step progress, holds, chain-verification badge, access-review attestation flow; marketing/customer consent capture points.

## Backend Changes
Audit-service compliance module; ~15 services implement the privacy pair (template helper in `@rocketcrm/common` for the common Prisma patterns); retention workers; verification job.

## Validation Rules
Erasure blocked by active legal hold (surfaced, not silent); retention minimums per data class (audit ≥ 1y default); DSR identity verification required before export; policies changes audited.

## Edge Cases
Subject present in multiple tenants (DSR is per-tenant; cross-tenant only via separate requests); backups containing erased data (documented restore-then-re-erase runbook — honest limitation); chain verification failure (alert + freeze retention jobs pending investigation); erasure of a user referenced by FKs (anonymize-in-place `deleted-user` principal, never break referential integrity).

## Testing Checklist
- [ ] Chain: ingest→verify specs incl. tamper detection; backfill correctness
- [ ] DSR e2e in staging: export bundle completeness across seeded services; erasure leaves no PII (scripted PII scan)
- [ ] Retention dry-run vs live parity; legal-hold block
- [ ] Crypto-shredding spec: audit diff unreadable post-erasure, structure intact
- [ ] Access-review report matches authorization-service ground truth

## Acceptance Criteria
A DSR completes inside the SLA with a downloadable evidence trail; a tampered audit row is detected by verification; an auditor receives an export bundle + access-review attestations without engineering involvement.

## Dependencies
Docs 03/04/05, 06 (access data), 19 (bundles), 24 (SLA timers). Heaviest cross-service doc — schedule generously.
