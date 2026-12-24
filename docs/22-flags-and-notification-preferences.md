# 22 — Feature-Flag Consumption & Notification Preferences

**Phase:** 3 · **Blueprint epics:** I6, I7 · **Completion status:** ✅ Complete (2026-07-14)

## Objective
Close two "backend exists, product doesn't use it" gaps: the feature-flags service (with per-tenant overrides) is consumed by **no** frontend, and notification preferences don't exist server-side (users can't control what they receive).

## Scope
- In: flags SDK provider + server-side flag/license gating; notification-service preferences + digest scheduling; portal/customer preference UI.
- Out: flag targeting rules beyond tenant overrides (percentage rollouts — backlog); marketing-email preference center.

## Functional Requirements
1. **Flags server-side:** guarded routes can declare `@RequireFlag('module.sales.forecasting')`; disabled flag/license ⇒ 404-style hide (per blueprint §5.6: feature-off is invisibility, not 403).
2. **Flags client-side:** BFFs resolve the tenant's flag set at session start (cached, 60s TTL) into a `FlagsProvider`; nav items/pages/widgets may declare a `flag` alongside `permission` in the config registries; both must pass to render.
3. **License gating:** module-level licenses (feature-flags service already models licenses) gate whole nav sections the same way.
4. **Notification preferences:** per user × category (approvals, mentions, assignments, billing, system) × channel (in-app, email): on/off + digest option (immediate/daily/weekly); enforced at dispatch in notification-service; sensible seeded defaults; compliance-critical notifications (security, password) are non-optional.
5. Preferences UI in portal + customer settings; digest scheduler sends grouped summaries.

## Technical Design
- Flags: `@RequireFlag` decorator + resolver in `@rocketcrm/authz` (same cache/versioning machinery as permissions — flags service publishes `flags.changed`); SDK `FlagsService` client exists? (verify; add `getEffective(tenantId)` returning merged base+override set); `useFlag()` hook + `flag` field on NavItem/widget registries.
- Preferences: `notification_preferences` (userId, tenantId, category, channel, mode immediate|digest_daily|digest_weekly|off) checked in the dispatch path before enqueue; digest: BullMQ repeatable jobs aggregating suppressed-into-digest notifications into one templated email; category taxonomy added to notification templates' metadata.
- Non-optional categories enforced server-side (dispatch ignores prefs for `security.*`).

## Database Changes
notification db: `notification_preferences`, `digest_queue` (pending digest items). Migrations via doc 04.

## API Endpoints
`GET /platform/flags/effective` (tenant-scoped, any authenticated user) · `GET/PUT /notifications/preferences` · `POST /notifications/test` (send-myself-a-test, guard `notification.template.read`).

## Frontend Changes
FlagsProvider + hook ×3 apps; nav/widget registry `flag` fields; Preferences panel (matrix UI: category rows × channel toggles + digest select) in portal + customer settings; admin flag pages gain the already-missing toggle/override write actions (small, guard `platform.flag.update`).

## Backend Changes
authz package flag resolver; notification dispatch check + digest worker + templates; flags-service effective-set endpoint + change events.

## Validation Rules
Unknown category/channel rejected; digest hour configurable per user TZ (default 08:00); flag keys namespaced `module.*` and registered (CI check like permission keys).

## Edge Cases
Flag flip mid-session (server hides instantly via guard; client refreshes ≤60s — acceptable, document); user with digest mode receiving an approval that then gets approved by someone else (digest renders current state, not stale call-to-action); preferences for a channel the tenant hasn't configured (hidden, not shown-disabled).

## Testing Checklist
- [x] `@RequireFlag` specs: off→404, on→pass, license variant
- [x] Nav registry spec: flag+permission conjunction
- [x] Dispatch preference-check specs incl. non-optional categories
- [ ] Digest worker spec: aggregation, TZ send-hour, empty-digest suppression
- [ ] Playwright: toggle a pref → notification suppressed; flip a flag in admin → portal nav updates

## Acceptance Criteria
Admin disables `module.assistant` for a tenant → the assistant vanishes from that tenant's nav and its routes 404 server-side; a user sets approvals to daily-digest and receives one summary email instead of five singles — security notices still arrive immediately.

## Dependencies
Docs 02 (authz resolver machinery), 03, 04. Preference UI reuses doc 08's settings surfaces.
