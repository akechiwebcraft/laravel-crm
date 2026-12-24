
+# 08 — Session Security & Account Self-Service

**Phase:** 2 · **Blueprint epics:** C3, C4, C5, C6, C8 · **Completion status:** ✅ Complete 2026-07-11

## Objective
Bring session handling to enterprise expectations: MFA enrollment UI, session list/revoke, idle timeout with expiry warning, per-tenant password policy, and role-change → session refresh (completing doc 02's `permVersion` loop on the frontend).

## Scope
- In: identity-service policies; portal/customer/admin settings surfaces; BFF session middleware.
- Out: SSO (doc 16).

## Functional Requirements
1. Settings → Security: enroll/disable TOTP MFA (QR + verify), view recovery state; change password (current + new, policy-checked).
2. Settings → Sessions: list active sessions (device/IP/last-seen from `UserSession`), revoke one or all-others.
3. Idle timeout (per-tenant configurable, default 30m) signs the user out; a warning toast/dialog appears 2 minutes before with "stay signed in".
4. Per-tenant password policy (length/classes/reuse-history) editable by admins, enforced at registration/reset/change/accept.
5. When `permVersion` changes, the BFF silently re-fetches grants and rewrites the session cookie — role changes propagate without re-login.

## Technical Design
- Identity: `password_policies` + `session_policies` tables (per tenant, defaults seeded); refresh endpoint returns current `permVersion`; policy enforced in the existing password module.
- BFF: middleware tracks last-activity in the session cookie; on activity after warning threshold, sliding refresh; on idle expiry, clear cookies + redirect with reason; on `x-perm-version` drift (compared to cookie), call `GET /authorization/users/:id` and rewrite `rc_user`.
- UI: shared `SessionExpiryWatcher` client component (portal/admin/customer); settings panels reuse existing card patterns.

## Database Changes
identity db: `password_policies`, `session_policies`; `UserSession` gains `lastSeenAt`, `userAgent`, `ip` if missing — migrations via doc 04.

## API Endpoints
`GET/DELETE /auth/sessions` (+ `/auth/sessions/:id`) · `POST /auth/mfa/enroll|verify|disable` (verify existing service support; expose what's missing) · `GET/PUT /tenants/:id/policies/password` · `GET/PUT /tenants/:id/policies/session` · refresh response gains `permVersion`.

## Frontend Changes
Security + Sessions settings panels ×3 apps (share via `@rocketcrm/ui` composition); expiry watcher; login page shows "signed out due to inactivity" notice.

## Backend Changes
Identity policy modules + guards (`settings.tenant.update` for policy writes); audit events for MFA/session/policy mutations.

## Validation Rules
Policy bounds (min length 8–128, warning ≥60s before timeout, idle 5m–24h); MFA disable requires current TOTP or recovery path.

## Edge Cases
Multiple tabs (activity in any tab defers timeout — use cookie freshness, not per-tab timers); revoking the *current* session → immediate logout; permVersion refetch failing → keep old grants, retry next request (never fail open to more access); admin lowering idle timeout applies on next activity, not by killing sessions.

## Testing Checklist
- [x] Policy enforcement specs across register/reset/change/accept (`auth.service.spec.ts`, `invitations.service.spec.ts`, `policies.service.spec.ts`)
- [x] Session list/revoke specs incl. current-session case (`sessions.service.spec.ts`)
- [x] Absolute-session-cap + lastSeenAt-slide specs (`token.service.spec.ts`)
- [x] Gateway route specs for the newly-protected self-service auth prefixes + `/policies` (`routes.spec.ts`)
- [x] Audit event-mapper specs for MfaEnrolled/MfaDisabled/SessionRevoked/PasswordPolicyUpdated/SessionPolicyUpdated
- [ ] Manual: MFA enroll → logout → login with TOTP; idle warning → stay signed in (no live stack in this dev environment — see Blockers)

## Acceptance Criteria
An admin can set a 15-minute idle policy and see it bite; a user can enroll MFA and manage sessions unaided; revoking a role updates a *live* session within ~45s (heartbeat interval, well under the "a minute" bar) via the BFF permVersion-drift check — verified at the unit/integration level, not against a running two-browser session (no live stack in this environment).

## Dependencies
Docs 02 (permVersion), 04, 07 (shared auth surfaces).

## Implementation Notes (2026-07-11)

**Identity-service**: `TenantPasswordPolicy`/`TenantSessionPolicy`/`PasswordHistory` tables (migration `20260711200000_session_security_policies`, applied + verified drift-free); `PoliciesService` (`services/identity-service/src/modules/policies/`) enforces composition + reuse-history at register/reset/change/accept and is the source of truth for idle/warning/absolute-session values. `TokenPair` gained `permVersion`; `TokenService.rotate` now rejects rotation once the session's own (policy-capped) `expiresAt` or `revokedAt` says it's dead, and slides `lastSeenAt` on every successful rotation. `SessionsService.listActive` reports a `current` flag; session revocation (single or "others") emits `SessionRevoked`. MFA enroll/disable emit `MfaEnrolled`/`MfaDisabled`. New catalog-safe endpoints: `GET/PUT /policies/password`, `GET/PUT /policies/session` (self-tenant-scoped via `@CurrentUser`, not the doc's illustrative `/tenants/:id/...` shape — reads open to any authenticated user, writes gated on `settings.tenant.update`).

**Real bug found and fixed along the way**: the gateway's route table marked the entire `/api/v1/auth` prefix public, so `/auth/me`, `/auth/logout`, `/auth/change-password` and `/auth/mfa/*` never got `x-user-id`/`x-tenant-id` stamped — since doc 03 added `@rocketcrm/authz`'s `PermissionsGuard` (which reads those headers, not the Passport-decoded JWT) to identity-service, every one of those routes has 403'd through the gateway since doc 03 shipped. Fixed by carving out non-public routes for those four prefixes ahead of the general `/auth` entry in `apps/gateway/src/proxy/routes.ts`. Also fixed a pre-existing casing bug: `AuthService.setupMfa` returns `otpAuthUrl` but the SDK and portal's MFA UI both read `otpauthUrl` — the QR/manual-entry secret was silently `undefined` at runtime before this doc's QR work surfaced it.

**SDK**: `PasswordPolicy`/`SessionPolicy` models; `identity.getPasswordPolicy/updatePasswordPolicy/getSessionPolicy/updateSessionPolicy`; `Session.lastSeenAt`; `SessionUser.permVersion` (portal/admin/customer `types.ts`).

**`@rocketcrm/ui`**: new shared `SessionExpiryWatcher` pattern component — headless idle timer + "stay signed in" `Dialog`. Two-mode heartbeat contract: `{ activity: true }` on genuine interaction slides the server-side idle clock; `{ activity: false }` on the ~45s background poll (permission-drift resolution only) and on the pre-expiry reconciliation check explicitly does **not** slide it — a tab left open with zero interaction still times out, and a tab whose local clock expires first reconciles with the server (another tab's real activity may have kept the shared activity cookie fresh) before signing out. Caught and fixed during edge-case review against this doc's own "multiple tabs" requirement — an earlier version would have let any open, visible tab keep a truly idle session alive forever via its own drift-poll, and separately let one idle tab kill a session another tab was actively using.

**BFF (×3 apps)**: `rc_activity` cookie (httpOnly) is the idle-timeout source of truth, written at login and read/written by a new `POST /api/auth/heartbeat` route (identical shape in portal/admin/customer) that also does the permVersion-drift check (`GET .../version` → on mismatch, `GET .../:id` → rewrite `rc_user`). The catch-all `/api/[...path]` proxy also touches activity on every authenticated call (real app usage always counts). Portal ships the idle watcher + Security (change password with live tenant policy hint, MFA enroll with a real QR code via `qrcode.react` + one-time recovery-code display, sessions list with revoke) + Sessions tabs in both Settings and Profile, plus a tenant Security Policy editor (password/session) in Settings → Organization gated on `settings.tenant.update`. Admin and customer get the same Security/Sessions self-service (new `components/account/*`, previously nonexistent in admin) but not the tenant policy editor UI — a scope decision (admin's own account sits in the platform tenant; per-customer-tenant policy management already belongs to that tenant's own portal). All three login pages show a "signed out due to inactivity" notice on `?reason=idle`.

**Known follow-ups** (not blocking, tracked in MASTER_PROGRESS): no "regenerate recovery codes" or "view remaining recovery-codes count" UI (no backend endpoint exists for either); no live two-browser verification of the permVersion-drift propagation in this dev environment.
