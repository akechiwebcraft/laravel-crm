# 24 — Workflow & Approval Engine

**Phase:** 4 · **Blueprint epic:** I2 · **Completion status:** ✅ Complete 2026-07-14 (engine + designer + unified inbox landed; **auto-triggering from domain events** and **legacy-chain cutover/removal** deferred — see MASTER_PROGRESS doc-24 log + Blockers for why: events are still log-only in this codebase, and dual-run cutover needs a staging env)

## Objective
Replace the hard-coded approval chains (timesheet, sales governance, WBS, project requests) with a configurable workflow service: triggers, conditions, actions, and an approval designer — the automation backbone Zoho/Dynamics-class products are sold on.

## Scope
- In: new `workflow-service`; v1 node types (trigger/condition/approval/action/delay/notify); approval designer UI; migration of the four existing chains; `/actions` inbox re-pointing (doc 13's seam).
- Out: visual free-form canvas (v1 is a structured step list), cross-tenant templates marketplace, custom code steps.

## Functional Requirements
1. Tenant admins (`platform.workflow.manage` — seed) build workflows: **trigger** (domain event from `@rocketcrm/contracts`, e.g. `timesheet.submitted`, `deal.stage_changed`, schedule, or manual) → **conditions** (field predicates incl. custom fields) → **steps**: approval (approvers by role/org-unit/manager-of-requester/specific users; ANY/ALL; escalation after N hours), update-field, create-task, send-notification, webhook-call (doc 26), delay.
2. Workflows are versioned; in-flight instances finish on their version; drafts test-runnable against a sample payload.
3. Approvals surface in the doc-13 inbox via the same `PendingAction` shape; approve/reject/reassign with comment; delegation honored (doc 06).
4. The four legacy chains are recreated as seeded system workflows per tenant and the hard-coded paths removed from their services. Two **new** seeded scheduled workflows ship with them (blueprint §9): timesheet submission reminders (nudge unsubmitted users before period end) and timesheet period-lock (lock periods pre-payroll/invoice via the `timesheet.lock` action).
5. Full instance timeline (steps, actors, timestamps, outcomes) visible per record + audited.

## Technical Design
- **workflow-service** (port 3024, template slice): `workflow_definitions`/`versions` (steps as validated JSON), `workflow_instances`/`step_runs`, `approval_requests`/`approval_actions`, `sla_policies`/`sla_timers`.
- Execution: consumes contract events (extend the existing event bus usage; if events are HTTP/queue-based today, standardize on the notification service's Redis/BullMQ transport), evaluates conditions, drives steps as BullMQ jobs (delays/escalations = delayed jobs); idempotent step execution (instance+step run keys).
- **Actions call owning services' public APIs** with a workflow service-identity (internal auth, doc 05) + `actorContext` (workflow id, on-behalf-of) so guards and audit stay truthful — never direct DB writes.
- Approval resolution reuses authorization-service (roles/org-units) — approver sets computed at step start, recomputed on escalation.
- Designer UI: structured builder (step list + step config panels — reuse Stepper from doc 08? No: from blueprint §8 the Stepper component ships with doc 17-era work; verify availability, else build here), field pickers driven by metadata-service definitions (doc 23).
- Migration: per legacy chain — freeze old path behind a flag, seed equivalent workflow, dual-run in staging comparing outcomes, cut over, delete legacy code.

## Database Changes
workflow db (8 tables); target services lose approval-chain columns only after cutover (separate destructive migration, one release later per doc 10's rollback rule).

## API Endpoints
Definition/version CRUD + `POST /workflows/:id/test-run` · `GET /workflows/instances?entity=` + `:id/timeline` · `GET /approvals/pending` (replaces doc 13's per-service aggregation) · `POST /approvals/:id/approve|reject|reassign` · admin list of stuck instances + retry.

## Frontend Changes
Portal/admin Workflow section: list, builder, version history, instance timeline; record detail pages gain a Workflow tab; `/actions` re-pointed to the unified endpoint (UI unchanged — that was the design seam).

## Backend Changes
New service + wiring; event-transport standardization if needed; legacy-chain removal in 4 services; contracts: event catalog completeness pass (every module's mutations emit events — prerequisite audit).

## Validation Rules
Step-graph validation on save (no orphan steps, approval steps require resolvable approvers, webhook URLs HTTPS); max 50 steps/workflow; condition depth caps; test-run never executes external actions (dry-run adapters).

## Edge Cases
Approver set resolves empty (escalate to tenant owner + alert, never silently stall); entity deleted mid-instance (cancel with reason); workflow editing while instances in flight (versioning covers it); loops (workflow triggering its own trigger — hop-count guard + same-entity-same-workflow cooldown); clock changes/DST on delays (absolute UTC timestamps).

## Testing Checklist
- [ ] Engine specs: every node type, ANY/ALL approvals, escalation, delegation, idempotent re-delivery
- [ ] Dual-run parity report: legacy vs workflow outcomes on seeded scenarios for all four chains
- [ ] Loop/hop-guard + empty-approver specs
- [ ] Designer validation specs; test-run dry-run isolation
- [ ] Playwright: build a two-step approval, trigger it, approve from `/actions`, verify timeline

## Acceptance Criteria
All four legacy approval chains run as editable workflows with zero behavior regression (dual-run evidence); a tenant admin adds an "escalate to finance if deal discount > 20%" step without code; every instance is fully traceable.

## Dependencies
Docs 02/03/05 (service identity + guards), 04, 06 (delegation), 13 (inbox seam), 23 (field pickers). This is the largest doc — split PRs by engine/designer/migration.
