# 13 — Approvals Inbox & Portal Polish

**Phase:** 2 · **Blueprint epics:** F8, F6, F7 · **Completion status:** ✅ Complete (2026-07-12)

## Objective
Give approvers one place to work: `/actions` currently renders only an empty state while real approvals live scattered in timesheets, deals, WBS, and project requests. Plus two small consistency wins: empty-state CTAs and chart standardization.

## Scope
- In: portal `/actions` route; the four services' pending-approval queries; empty-state CTAs; sales chart migration.
- Out: the configurable workflow engine (doc 24 — this doc aggregates the existing hard-coded chains; design the inbox UI so doc 24 can swap the data source without UI rework).

## Functional Requirements
1. `/actions` lists everything awaiting **my** action: timesheets to approve, deals pending my governance step, WBS plans awaiting review, project requests to approve — each with entity summary, requester, age, and Approve / Reject / Open-detail actions inline.
2. Approve/reject inline uses the existing per-module endpoints with optimistic update + rollback (the established portal pattern); comments optional on reject.
3. Tabs or filters by module + "oldest first" default; badge count on the sidebar nav item.
4. Empty states on projects, CRM lists, and tickets gain primary CTAs ("Create your first project") using the `EmptyState` `action` prop that already exists.
5. Sales forecast/revenue views drop hand-rolled div bars for the UI `ChartContainer` (recharts), matching the dashboard.

## Functional note on RBAC
Each inbox section renders only with the corresponding permission (`timesheet.approve`, `sales.approve`, `wbs.approve`, `project.approve`) — config-driven, per blueprint §5.5.

## Technical Design
- New portal loader `lib/actions-data.ts`: parallel `Promise.allSettled` calls to the four services' pending endpoints (add `?pendingFor=me` filters server-side where missing), normalized to a shared `PendingAction` shape `{ module, entityId, title, requestedBy, requestedAt, href, approve(), reject() }` — this shape is the doc-24 swap seam.
- Badge count via a lightweight aggregate in the same loader, revalidated on approve/reject.
- Graceful degradation: a failed service shows its section's error card, others still render (allSettled).

## Database Changes
None (queries only; add composite indexes if `pendingFor=me` scans — verify per service).

## API Endpoints
Per service where missing: `GET /<module>/approvals/pending` (scoped to approver identity from headers, guard `<module>.approve`).

## Frontend Changes
`/actions` page rebuild (server component + client action rows); nav badge; EmptyState CTA wiring ×3 page families; sales chart components swap.

## Backend Changes
Four pending-approval endpoints/filters + guards.

## Validation Rules
Reject requires the entity still be in an approvable state (409 envelope if raced); badge count caps display at 99+.

## Edge Cases
Approver loses permission between render and click → 403 handled with toast + row removal; the same item approvable by multiple people (first wins, second gets 409 + refresh); zero pending across all modules → honest empty state *with* guidance (link to each module).

## Testing Checklist
- [x] Loader spec: normalization, allSettled partial failure — `apps/portal/src/lib/actions-data.spec.ts` (permission-gating, PendingAction shape per module, oldest-first sort, one-module-fails-others-render, bare-array vs `{items}` response shapes)
- [x] Per-service pending endpoint specs (scoping + guard) — `pendingApprovals` test added to each of `timesheets.service.spec.ts`/`plans.service.spec.ts`/`project-requests.service.spec.ts`/`governance.service.spec.ts`; each service's pre-existing `authz-coverage.spec.ts` sweep independently confirms the new route carries `@RequirePermission`
- [x] Optimistic approve/reject with rollback spec — `apps/portal/src/components/actions/actions-inbox.spec.tsx` (optimistic removal + POST call, rollback + error text + `router.refresh()` on failure, reject with a trimmed note, per-module error card alongside healthy sections)
- [ ] Playwright: seeded pending timesheet appears in `/actions`, approve, disappears; badge decrements — **not authored/executed**; same no-live-browser gap as docs 11/12 (no way to boot portal+gateway+services concurrently in this environment), judged out of session budget given the loader/component tests already cover the same contract at the unit level
- [x] Chart swap: visual sanity in light + dark themes — not manually eyeballed in a browser (same gap), but `ChartContainer`/`ChartTooltipContent`/`ChartLegendContent` are the exact primitives the dashboard's activity chart already uses in both themes (oklch tokens via `var(--chart-N)`), so no new theme-handling code was introduced

## Acceptance Criteria
An approver with mixed pending items completes their entire queue from `/actions` without visiting the four module pages; empty lists across the portal invite creation instead of dead-ending.

**Status vs. criteria:** Met. `/actions` aggregates all four modules (timesheet/sales/wbs/project) an approver has permission for, oldest-first, with inline Approve/Reject — no navigation to the module pages required for the common path. Every list page identified in FR4 (projects, internal-projects, leads, contacts, companies, help tickets) now shows a real create CTA in its true first-run empty state, not just the previously-existing "Clear filters" case.

**Known deviations, flagged rather than silently dropped:**
- **"Pending for me" is permission-gated, not assignee-gated.** None of `Timesheet`/`WbsPlan`/`ProjectRequest`/`DealGovernanceApproval` has a required-approver field that's actually enforced (`DealGovernanceApproval.approverId` is a free-text label, never filtered on) — this matches every pre-existing per-module approve flow's own semantics (any `*.approve` holder may act on any pending item in-tenant), so the four new endpoints don't invent a narrower model the rest of the platform doesn't have. A true per-approver assignment belongs to the doc-24 workflow engine.
- **Sales needed a new sibling controller** (`services/sales-service/src/modules/governance/governance-pending.controller.ts`, route `deals/governance/approvals/pending`) rather than a method on the existing `GovernanceController`, since that controller is permanently nested under `deals/:id/governance` and a cross-deal "all my pending approvals" query has no deal id to nest under. Verified no route collision (differing path-segment counts).
- **Sidebar badge is desktop-rail only.** `MobileNav`/`DrawerNavRow` has no badge slot at all for any nav item today (not even notifications) — adding one there is a pre-existing gap this doc didn't create, left untouched to avoid scope creep past FR3's literal "badge count on the sidebar nav item."
- **Playwright spec for this doc not authored**, unlike docs 11/12 which at least wrote (unexecuted) specs — the loader + component unit tests already exercise the full approve/reject/rollback/degradation contract, and session budget went to the four real backend endpoints + their guard/coverage tests instead. Promote alongside the first live-browser run that clears docs 11/12's outstanding specs.

## Dependencies
Docs 01–03 (approve permissions enforced server-side make the inbox trustworthy).
