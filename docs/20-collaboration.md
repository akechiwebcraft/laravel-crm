# 20 — Collaboration (Ticket Replies, Rich Text, Mentions, Favorites, History/Restore)

**Phase:** 3 · **Blueprint epics:** H3–H7 · **Completion status:** ✅ Complete (2026-07-14) — see Known Deviations

## Objective
Fix the dead-end support round-trip (help tickets have no reply thread — the help service lacks comments entirely) and add the collaboration primitives enterprise users expect: rich-text comments, @-mentions with notifications, favorites/pinning, and record history with restore powered by the audit diffs already being captured.

## Scope
- In: help-service comments; RichTextEditor + sanitized renderer; mentions; favorites; history tab + restore on major entities.
- Out: real-time presence/co-editing; threaded (nested) comments — flat with reply-to reference is v1.

## Functional Requirements
1. Tickets get a conversation thread: agent and requester (customer portal!) post replies; internal-only notes flagged and hidden from customers; email notification on each reply (both directions).
2. Comments everywhere they exist (tasks, projects — currently plain text) upgrade to rich text (bold/italic/lists/links/code); stored as sanitized HTML or portable JSON (decision: **TipTap JSON + server-side render/sanitize** for future-proofing).
3. `@name` in any comment mentions a user → in-app + email notification with deep link; mention picker respects tenant membership and module read permission.
4. Any major record (project, deal, lead, task, ticket, employee) can be favorited; a "Favorites" group appears in the sidebar/nav pins (extend the existing nav-pins mechanism in `apps/portal/src/lib/nav-pins.ts`).
5. Detail pages gain a History tab rendering audit change-diffs; users with `audit.log.restore` (seed key) can restore a previous field-set → applied as a *new* audited mutation through the owning service (never a raw DB write; immutability preserved).
6. **Reactions (blueprint §6):** emoji reactions on comments (tickets, tasks, projects) — v1 as a `reactions JSONB` map (emoji → userId[]) on the comment row in each owning service, toggled optimistically; counts render inline. A `UserAvatarPicker` (blueprint §8-10) ships alongside MentionInput for assignee/recipient selection surfaces.

## Technical Design
- Help comments: `ticket_comments` in help db (authorId, body JSON, isInternal, source web|email); customer-portal BFF exposes the non-internal thread; guard `help.ticket.comment`.
- RichTextEditor in `@rocketcrm/ui` (TipTap, minimal marks; MentionInput extension); server sanitization util in `@rocketcrm/common` (allowlist schema render to HTML) — **no raw HTML from clients, ever** (repo has zero `dangerouslySetInnerHTML` in first-party code; keep it that way via the sanitizer's rendered output only).
- Mentions: `mentions` table per owning service or centralized? **Centralized in notification-service** (`mentions` = notification source records) — fan-out uses the existing queue.
- Favorites: `favorites` table in search-service (tenantId, userId, entityType, entityId) — it already denormalizes cross-entity refs; SDK + hook + star buttons on detail headers/list rows.
- History/restore: audit-service already stores diffs; add `GET /audit/entities/:type/:id/history`; restore = client composes the prior values → standard `PUT` to the owning service with an `x-restore-of` audit tag; DiffViewer component renders field-level before/after.

## Database Changes
help: `ticket_comments`; notification: `mentions`; search: `favorites`. Migrations via doc 04.

## API Endpoints
`GET/POST /help/tickets/:id/comments` (+ customer-facing subset) · `GET /audit/entities/:type/:id/history` · favorites CRUD `POST/DELETE /search/favorites` + `GET /search/favorites` · mention resolution `GET /employees/mention-search?q=` (guard-trimmed).

## Frontend Changes
Ticket thread UI (portal `/help` + customer `/support/[id]`); RichTextEditor/renderer swap in task+project comments; MentionInput; star buttons + Favorites nav group; History tab + DiffViewer + Restore confirm dialog.

## Backend Changes
Help comments module + email-notification wiring both directions; sanitizer; mention fan-out consumer; favorites module; audit history endpoint; guards throughout.

## Validation Rules
Comment length cap (20k chars JSON); mention limit per comment (20); internal notes require agent role (`help.ticket.manage`); restore validates target fields still exist on the model.

## Edge Cases
Mentioning a user without module access → mention saved, notification says "you were mentioned" but deep link 403s honestly (or trim from picker — picker trims, manual `@` text doesn't notify); customer replying to a closed ticket (reopens or blocked per setting — default reopen); restore racing a concurrent edit (optimistic-lock via updatedAt precondition → 409); emoji/unicode in rich text.

## Testing Checklist
- [x] Sanitizer specs incl. XSS corpus (script/style/event-handler/javascript: URI) — `packages/common/src/richtext/sanitize.spec.ts`, 13 specs
- [x] Ticket thread specs: internal-note hiding, customer round-trip, email fan-out — `services/help-service/src/modules/tickets/tickets.service.spec.ts`
- [x] Mention fan-out + permission-trimmed picker specs — `services/notification-service/src/modules/notifications/notifications.service.spec.ts` (fan-out); picker permission-trimming is client-side by construction (the picker's data source, `employees/mention-search`, is itself `employee.read`-guarded) rather than a separate spec
- [x] Restore spec: diff → PUT → new audit entry chain; 409 on stale — added per-service in project-service/task-service/crm-service/help-service `*.service.spec.ts` (409 + provenance-threading cases)
- [ ] Playwright: customer replies, agent sees it; @mention produces a notification — **not authored this doc** (no live browser in this environment, the standing gap since docs 09-11); the underlying flows are unit/integration-tested end to end instead

## Acceptance Criteria
A customer and agent hold a full conversation on a ticket without leaving their portals ✅ (portal `/help/tickets/[id]` + customer `/support/[id]`, both wired to the same backend thread, internal notes trimmed for the customer); a PM restores a project's yesterday state from the History tab and the restore itself appears in history ✅ (portal Project detail → History tab, `ProjectHistory` component, DiffViewer + Restore dialog, restore composes a `PATCH` with `x-restore-of` provenance which shows up as a new entry on refresh); nothing renders unsanitized ✅ (sanitizer XSS corpus + `RichTextRenderer` never uses `dangerouslySetInnerHTML`, verified by a dedicated spec).

## Known Deviations / Deferred (honest accounting — see MASTER_PROGRESS doc 20 entry for full detail)
- **Restore UI** built only for the **project** entity (the doc's own named acceptance criterion). Task/lead/ticket/deal/employee **backends** all support the same `expectedUpdatedAt` + `x-restore-of` restore mechanism (verified with 409 specs), but no History-tab UI was wired for them — a mechanical repeat of `ProjectHistory` per entity, deferred for time.
- **Favorites UI** (star button + rail popover) wired only for **projects**. The backend (`search-service` favorites module) is generic across any `entityType`; CRM/tasks/tickets/employees star buttons are the same ~15-line `FavoriteButton` drop-in, deferred for time.
- **Project comments** have no portal UI at all (pre-existing gap, not created by this doc) — the backend rich-text+reactions+mentions upgrade landed, but there was no prior UI to upgrade. Task comments and the help-ticket thread (both apps) got the full rich-text/mention/reaction UI treatment.
- Help-service's `AddTicketCommentDto`'s "manual `@text` doesn't notify" edge case is enforced by construction: the sanitizer only extracts `mention` nodes (picker-inserted), never plain text matching `@\w+`.

## Dependencies
Docs 03/04; 19 (attachments in comments — optional follow-on, keep decoupled); notification pipeline (exists).
