# 29 — HRMS Track (Leave, Attendance, Performance, Recruitment, Assets)

**Phase:** 5 · **Blueprint epics:** L1–L6 · **Completion status:** ✅ 2026-07-15 · **Strategic gate: pursue only if the HRMS market is chosen**

## Objective
Expand from CRM/PSA toward the Darwinbox/BambooHR feature set. Employee-service (directory + capacity) and talentory (skills/L&D) are the seeds; this doc sequences the missing HR modules. Each sub-module is its own service built from the vertical-slice template and shipped **in order** — treat each numbered sub-section as a gate.

## Scope
- In (ordered): L6 org units → L1 Leave → L2 Attendance → L3 Performance/Goals → L4 Recruitment → L5 Assets/Announcements/Policies/Expenses.
- Out: Payroll (compliance-heavy; explicitly last, separate future doc), Travel/Visitors/Meetings (backlog).

## Functional Requirements (per sub-module)
- **L6 Org structure first:** departments/designations/locations become first-class `org_units` (doc 06 table) with an org-chart UI (TreePicker + OrgChart components, blueprint §8); manager relationships power approval routing everywhere below.
- **L1 Leave:** leave types + policies (accrual rules, carry-forward, proration), balances, request→approval (workflow-service), team calendar overlay, capacity-service sync (leave reduces availability), holiday calendars per location, reports + export.
- **L2 Attendance:** check-in/out (web; mobile PWA), shifts + rosters, regularization requests, monthly summaries, timesheet cross-check report.
- **L3 Performance:** goal/OKR trees with check-ins, review cycles (self/manager/peer forms), calibration view, links to talentory skills; outcomes feed the existing employee review surfaces.
- **L4 Recruitment:** requisitions (approval-gated), pipeline board (AccessibleBoard reuse), candidates (PII-flagged for doc-28 retention), interview scheduling + feedback forms, offers, hire→onboarding workflow (doc 24) creating the employee + provisioning checklist.
- **L5 Assets** (assignment lifecycle), **Announcements** (+read acknowledgements), **Policies** (versioned docs + acknowledgement tracking, files via doc 19), **Expenses** (claim→approval→reimbursement via billing).

## Technical Design
- Services: `leave-service` (3026), `attendance-service` (3027), `performance-service` (3028), `recruitment-service` (3029), `workplace-service` (assets/announcements/policies/expenses, 3030) — template slices with guards (doc 03 conventions), events, custom-fields targets (doc 23), workflow triggers (doc 24), report datasets (doc 25) from day one — **the platform docs 16–26 exist precisely so these modules are assembly, not invention.**
- Portal: new "People Ops" nav section, permission-gated per §5.5; manager surfaces join the existing `/reportees` area.
- Permission groups seeded per module (`leave.request.create`, `leave.request.approve`, `attendance.record.regularize`, `performance.review.submit`, `recruitment.candidate.read` …).

## Database Changes
Per blueprint §6 HRMS list: leave_types/policies/balances/requests, attendance_records/shifts/holiday_calendars, goals/goal_checkins/review_cycles/review_forms, requisitions/candidates/interviews/offers, assets/asset_assignments, announcements(+acks), policies(+acks), expense_reports/items. All via doc 04; all tenant-scoped.

## API Endpoints
Standard slice CRUD + the workflow verbs per module (request/approve/regularize/submit-review/extend-offer/acknowledge/claim) + report datasets + exports; capacity-sync internal events to employee-service.

## Frontend Changes
Per module: list/detail/create surfaces on the established patterns (URL-driven server components, optimistic writes, DataTable, FilterBar); leave calendar; attendance day/roster views; review forms; pipeline board; acknowledgement banners.

## Backend Changes
5 new services wired through gateway/compose/CI/k8s (routine via template); notification templates per event; audit everywhere.

## Validation Rules
Leave balance non-negative (policy-configurable negative cap); overlapping leave/attendance conflicts; review-cycle windows; offer approval before send; expense policy caps.

## Edge Cases
Mid-cycle policy changes (balances recomputed with audit trail); timezone-correct attendance across locations; candidate → existing employee dedupe; terminated employee with open items (exit workflow closes leave/assets/expenses — doc 24 exit template); retro leave against locked timesheet periods (blocked with guidance).

## Testing Checklist
- [ ] Per sub-module: guard 403 sweep, DTO validation, workflow round-trip, report dataset, export, e2e journey
- [ ] Leave↔capacity sync spec; attendance↔timesheet cross-check spec
- [ ] Accrual engine truth-table (proration, carry-forward, caps)
- [ ] Recruitment PII retention hooks verified against doc 28 policies
- [ ] Load: attendance check-in burst (9am spike) baseline

## Acceptance Criteria
Per sub-module gate: a real journey completes end-to-end (e.g. request leave → manager approves from `/actions` → team calendar + capacity reflect it → monthly report exports) with RBAC, audit, notifications, mobile, and a11y all passing the standard verification gate.

## Dependencies
Everything: docs 01–28 are the platform this track assembles on. Do not start before Phase 4 completes.
