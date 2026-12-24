# 27 — Billing Monetization & Tenant Lifecycle

**Phase:** 4 · **Blueprint epics:** I9, I10 · **Completion status:** ✅ 2026-07-14

## Objective
Turn billing from record-keeping into revenue operations: payment collection, metering, dunning, and the customer "pay" journey that currently dead-ends — plus tenant lifecycle (suspend/resume/archive) and usage-limit enforcement.

## Scope
- In: payment-gateway integration (redirect-based checkout), invoice payment, refunds/credit notes, usage metering, dunning, customer-portal pay journey, admin write actions (the read-only billing pages get their verbs), tenant lifecycle + limits.
- Out: tax engine integration (structure the fields, integrate later), self-serve plan changes in-portal (admin-driven v1), FX/multi-currency conversion.

## Functional Requirements
1. A customer opens an invoice in the customer portal and pays via hosted checkout (Stripe primary; Razorpay noted for regional — adapter pattern per hosting-policy discipline); payment reconciles via webhook; invoice → PAID; receipt notification.
2. Admin billing pages gain writes: mark-paid (manual/bank), void invoice, refund payment, issue credit note, cancel/change subscription — all guarded (`billing.*` keys exist) + audited.
3. Metering: seats (active users), storage (doc 19 usage), API calls (gateway counters) recorded as `usage_records`; plan limits visible per tenant; overage policy = notify + grace, never hard-stop mid-work (block *new* resource creation past grace).
4. Dunning: failed/overdue payments trigger a schedule (reminders at D+3/D+7/D+14 → suspension warning) via notification-service; state visible in admin.
5. Tenant lifecycle: suspend (users see an honest suspension page, owner sees billing resolution path; data intact), resume, archive (read-only export window, then scheduled deletion per doc-28 retention policies).
6. **Custom-domain verification (blueprint §7):** tenant admins add a custom domain (`TenantDomain` model exists), prove ownership via a DNS TXT challenge (`POST /tenants/:id/domains` → token, `POST /domains/:id/verify` → DNS lookup), and tenant resolution honors **verified** domains only; verification status + re-check surface in admin tenant detail.

## Technical Design
- Payment adapter in billing-service (`PAYMENT_DRIVER=stripe|razorpay|manual`): checkout-session create → redirect URL; webhook receiver (signature-verified, internal route) → idempotent reconciliation by provider event id. Manual driver keeps compose/dev fully offline (hosting-policy: free fallback = manual recording).
- Metering: gateway emits per-tenant API-call counters (Redis, flushed to `usage_records` hourly); identity emits seat counts on user activate/deactivate; ops emits storage deltas.
- Enforcement point: `@rocketcrm/authz` gains a `LimitsGuard` consulting cached tenant limits (feature-flags service licenses + plan quotas) on resource-creating routes.
- Suspension: tenant-service status → gateway middleware short-circuits suspended tenants (402-style envelope) except billing/support routes; BFFs render the suspension page.
- Money stays integer cents + currency code (existing repo rule).

## Database Changes
billing db: `payment_methods` (provider refs only, PCI stays with the provider), `usage_records`, `dunning_attempts`, `credit_notes`, `tax_rates` (structure); tenant db: lifecycle status fields. Via doc 04.

## API Endpoints
`POST /billing/invoices/:id/checkout` · provider webhook `POST /billing/webhooks/:provider` · `POST /billing/payments/:id/refund` · credit-note CRUD · `GET /billing/tenants/:id/usage` · tenant `POST /tenants/:id/suspend|resume|archive` · admin write actions on subs/invoices.

## Frontend Changes
Customer portal: Pay button + return/receipt states; admin: action menus on billing tables (confirm dialogs, reason capture), dunning status column, tenant lifecycle buttons + usage meters on tenant detail; suspension pages ×3 portals.

## Backend Changes
Billing adapter/webhook/dunning modules; gateway counters + suspension middleware; LimitsGuard; audit events for every money/lifecycle mutation.

## Validation Rules
Refund ≤ captured amount; void only unpaid invoices; suspend requires reason; webhook endpoints verify provider signatures + replay windows; all money ops idempotency-keyed.

## Edge Cases
Webhook arrives before redirect return (reconciliation is source of truth; return page polls); duplicate provider events (idempotency by event id); partial refunds; currency mismatch plan-vs-invoice (blocked at creation); tenant suspended mid-import/export job (jobs pause, resume on reinstate); metering counter loss on Redis failover (hourly flush + provider-side seat recount reconciliation job).

## Testing Checklist
- [ ] Adapter contract tests: stripe-mock + manual drivers; signature verification
- [ ] Reconciliation idempotency + out-of-order event specs
- [ ] Dunning schedule specs (timers via BullMQ fake clock)
- [ ] LimitsGuard: grace/block behavior; suspension middleware route allowlist
- [ ] Playwright: customer pays an invoice end-to-end against stripe-mock; admin refunds it

## Acceptance Criteria
Money flows: a real (test-mode) card payment marks the invoice paid and the receipt lands in the customer's inbox; an unpaid tenant progresses through dunning to suspension and back on payment — every step audited, no PCI data stored locally.

## Dependencies
Docs 03/04/05, 19 (storage usage), 22 (notification categories), 10 (webhook ingress config per environment).
