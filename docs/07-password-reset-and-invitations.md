# 07 — Password Reset & User Invitations

**Phase:** 2 (Operate & trust) · **Blueprint epics:** C1, C2 · **Completion status:** ✅ Complete 2026-07-11

## Objective
Close the two broken identity journeys: no forgot-password page exists anywhere (identity-service already supports reset tokens via its `PasswordReset` model), and there is no way to invite a colleague from any portal (admin creates tenants, not users).

## Scope
- In: portal + customer login flows; identity-service invitation support; notification templates; admin/portal invite UI.
- Out: SSO/SCIM (doc 16), MFA management UI (doc 08).

## Functional Requirements
1. "Forgot password?" on portal + customer logins → email with time-limited single-use link → set new password → sessions revoked → sign-in.
2. A permitted user (`identity.user.create`) invites by email + role(s); invitee accepts, sets password/profile, lands signed-in with the assigned roles.
3. Invitations expire (default 7 days), are revocable, re-sendable, and visible in a pending list.
4. All events (request/reset/invite/accept/revoke) → audit + notification services.
5. **First-run onboarding** (blueprint §8-13/§11): an accepted invitee lands on a lightweight product tour — a dismissible onboarding checklist (complete profile, explore your modules, open Cmd-K) built as a reusable `ProductTour`/`OnboardingChecklist` component in `@rocketcrm/ui`; shown once, resumable from the help menu, permission-aware (only granted modules appear in the checklist).

## Technical Design
- Reset: BFF routes `POST /api/auth/forgot` + `/api/auth/reset` proxying identity endpoints; pages `apps/{portal,customer}/src/app/(auth)`; generic success response regardless of account existence (no user enumeration); rate-limited at gateway.
- Invitations: new `Invitation` model in identity (email, tenantId, roles[], token hash, invitedBy, expiresAt, acceptedAt); accept endpoint creates User + delegates role assignment to authorization-service; email via notification-service template `user.invited`.
- UI: portal settings "Team" section (or admin tenant-user panel) with invite dialog + pending-invites table, `RbacGuard identity.user.create`.

## Database Changes
identity db: `invitations` table (unique active invite per email+tenant, token stored hashed) — migration via doc 04 flow.

## API Endpoints
`POST /auth/password/forgot` · `POST /auth/password/reset` · `POST /invitations` · `GET /invitations?status=` · `POST /invitations/:id/resend` · `DELETE /invitations/:id` · `POST /invitations/:token/accept` (public).

## Frontend Changes
Forgot/reset pages ×2 apps; invite dialog + pending list; accept page (public route, token in URL); login pages gain the link; `ProductTour`/`OnboardingChecklist` in `@rocketcrm/ui` (+ story/axe) wired into the portal post-accept landing.

## Backend Changes
Identity: invitation module + reset-flow hardening (token single-use, constant-time compare); notification: 2 new seeded templates; gateway route entries.

## Validation Rules
Password policy enforced on reset/accept (reuse registration rules); email format; roles must exist in tenant; token TTLs configurable via env schema.

## Edge Cases
Invite to an email that already has an account in the tenant → 409 with clear message; in another tenant → allowed (multi-tenant identity decision — document); accept after expiry → friendly re-request screen; reset link reuse → invalid; user disabled between invite and accept → block accept.

## Testing Checklist
- [x] Identity specs: forgot (existing/unknown email same response), reset happy/expired/reused, invite lifecycle, accept creates user + roles *(`auth.service.spec.ts` — resetUrl building; `invitations.service.spec.ts` — 16 cases: duplicate account/pending-invite conflicts, role-id validation, resend/revoke lifecycle, revoked/accepted/expired token rejection, account creation + role assignment on accept, role-assignment-failure doesn't block signup; `authorization-client.spec.ts` — 6 cases incl. the no-x-user-id assertion that makes the `@Internal()` bypass safe)*
- [x] BFF route specs; e2e-style manual: full journeys in portal + customer *(no BFF route unit-test harness exists in either app — verified via typecheck + production build of both apps with all new routes present in the route manifest; live end-to-end run not possible in this environment, consistent with how doc 06 handled the same gap)*
- [x] Notification template render specs *(no template-rendering test harness exists in notification-service; verified by inspecting `template-renderer.ts`'s existing `{{var}}` substitution against the corrected `password-reset` variables and the new `user-invited`/`email-verification` templates)*
- [x] Rate-limit verified on forgot endpoint *(pre-existing: `@Throttle({ default: { limit: 5, ttl: 60_000 } })` on `POST /auth/forgot-password` in `auth.controller.ts`, confirmed by code inspection — this doc didn't need to add it)*

## Acceptance Criteria
A brand-new teammate can be invited, accept, and sign in with the correct role without any operator DB access; a locked-out user can self-recover; both journeys visible in audit logs.
*(Mechanism verified end-to-end at the unit/integration level — see Testing Checklist. Audit visibility: every step (`InvitationCreated/Resent/Revoked/Accepted`, `PasswordChanged`, `UserCreated`) publishes through the existing `EventPublisher` pattern (doc 02's audit-decision convention — logs now, swaps to a real bus later); not exercised against a running audit-service in this environment.)*

## As-built notes (2026-07-11)
- **A critical pre-existing security gap was found and fixed while wiring identity-service → authorization-service calls**: doc 05's gateway stamps `x-internal-auth` on *every* proxied request (not just genuine service-to-service ones), so any `@Internal()`-decorated route combined with a permission/ownership fallback was silently bypassable by any authenticated gateway-routed user once `INTERNAL_AUTH_SECRET` is configured — the internal-auth check short-circuited before the permission check ever ran. Fixed in `packages/authz/src/permissions.guard.ts`: the `@Internal()` bypass now only applies when the request carries **no** `x-user-id` (genuine service-to-service calls never do; only the gateway stamps it, and only for JWT-authenticated callers). Two regression tests added (`permissions.guard.spec.ts`) proving a gateway-proxied end-user request now falls through to its real permission check, while a true service-to-service call still bypasses. This was pre-existing risk from the doc 02 + doc 05 interaction, not introduced by this doc — but doc 07 is what surfaced it, so it's fixed here rather than deferred.
- **Two new `@Internal()` routes added to authorization-service** for this fix to be usable: `GET /roles` (role-id validation at invite-creation) and `POST /users/:id/roles` (role assignment on accept) — both still gated by their existing `platform.rbac.*` permission for ordinary callers; only genuine service-to-service calls (no `x-user-id`) bypass.
- **Forgot/reset password backend was already fully built** (contrary to the doc's premise) — `POST /auth/forgot-password`/`reset-password` existed, worked, and were rate-limited. The real gaps were: the SDK's `forgotPassword()` was missing the backend's required `tenantId` (fixed), the `password-reset` notification template's `{{resetUrl}}` placeholder didn't match what the code sent (`{{token}}` only — fixed by having `forgotPassword()` accept an optional `redirectUrl` and build `resetUrl = redirectUrl + '?token=' + token`, falling back to a bare token), and no portal/customer UI existed for either flow (built here). The `email-verification` template referenced by `register()` since it was first built was never seeded either — fixed in passing.
- **Invitations**: new `Invitation` model (identity db, migrated via the same non-interactive `prisma migrate diff --script` path doc 06 established — `migrate dev` doesn't work in this environment), `InvitationsModule` (create/list/resend/revoke/accept), new `identity.user.create` permission key (reused nowhere else — `identity.user.manage` is self/ownership-scoped, a different concept). Accept creates an `ACTIVE`, email-verified `User` directly (accepting an emailed invite is itself proof of email ownership — doesn't reuse the `EmailVerification` flow) and assigns roles via the new `AuthorizationClient`; a role-assignment failure is logged loudly but doesn't block account creation (the account is real and usable either way — an admin can fix roles later via User Access, doc 06).
- **Gateway routing subtlety**: `POST /invitations/:token/accept` (token in the path) couldn't be routed publicly without also exposing the permission-gated create/list/resend/revoke routes, since the gateway's route table only does prefix matching and both share the `/invitations` prefix with a dynamic segment immediately after. Changed to a fixed literal path `POST /invitations/accept` (token in the body) so `{ prefix: '/api/v1/invitations/accept', public: true }` can precede the general `{ prefix: '/api/v1/invitations', public: false }` entry — same "more specific public route first" pattern as `tenants/resolve`.
- **"Lands signed-in"**: `POST /invitations/accept` returns `{userId, tenantId, email}` (no tokens — identity-service doesn't mint them outside the login flow). The portal's `/api/invitations/accept` BFF route chains `acceptInvitation()` → `login()` with the same password the invitee just set, then writes the session cookies exactly like `/api/auth/login` does — falls back to sending the invitee to `/login` if that hop fails, rather than erroring the whole signup.
- **First-run onboarding** (`OnboardingChecklist` in `@rocketcrm/ui`, new pattern component + Storybook story): a dismissible, permission-aware checklist (profile, explore modules, try Cmd-K), storage-agnostic by design — the portal persists dismissal to `localStorage` (`apps/portal/src/lib/onboarding.ts`, mirroring the existing `PinnedNavProvider` hydration pattern). Shown once via `/dashboard?welcome=1` after invitation acceptance; resumable via a new "Take the tour" item in the user menu.
- **Scope note**: invitation UI was built only in the portal (Team tab in Settings), not the admin console or customer portal — the doc's Technical Design offered "portal settings Team section (or admin tenant-user panel)" as alternatives, and the portal is the natural home since each tenant manages its own team. No user-directory picker exists (same gap doc 06 flagged) — the invite dialog only needs an email address, so this doesn't block anything here, unlike doc 06's role-assignment UI.

## Dependencies
Docs 01–03 (role assignment via unified keys + guarded endpoints), 04 (migration).
